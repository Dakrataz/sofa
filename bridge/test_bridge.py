#!/usr/bin/env python3
"""
End-to-end test of the bridge: a local Syncplay server, four viewers with real mpv, and everything that can go
wrong at the start.

  python bridge/test_bridge.py --mpv mpv --video test/test.mkv

mpv runs without picture and sound here, so this also works on a build server.
"""
import argparse
import json
import os
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
PORT = 18999


LOGS = []


class Viewer:
    def __init__(self, name, a, tmp, **other):
        """`other` replaces the host, mpv or video, to see what happens when something is wrong."""
        self.name, self.events, self.cond = name, [], threading.Condition()
        self.log = open(os.path.join(tmp, name + ".log"), "w", encoding="utf-8")
        LOGS.append(self.log)
        self.p = subprocess.Popen(
            [*([a.bridge] if a.bridge else [sys.executable, os.path.join(HERE, "sofa_bridge.py")]), "--syncplay", a.syncplay,
             "--config-dir", os.path.join(tmp, name), "--host", other.get("host", "127.0.0.1:%d" % PORT), "--name", name,
             "--room", other.get("room", "friday-anime"), "--mpv", other.get("mpv", a.mpv), "--file", other.get("video", a.video),
             "--mpv-arg=--vo=null", "--mpv-arg=--ao=null",
             *(["--film-folder", other["film_folder"]] if "film_folder" in other else ["--mpv-arg=--no-config"]),
             "--mpv-arg=--script-opts=viewer=%s-%d" % (name, os.getpid())],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=self.log, text=True, encoding="utf-8",
            start_new_session=os.name != "nt")
        threading.Thread(target=self._read, daemon=True).start()

    def _read(self):
        for line in self.p.stdout:
            e = json.loads(line)              # any non-JSON on stdout is a failure
            with self.cond:
                self.events.append((time.time(), e))
                self.cond.notify_all()

    def send(self, cmd, **k):
        self.p.stdin.write(json.dumps({"cmd": cmd, **k}, ensure_ascii=False) + "\n")
        self.p.stdin.flush()

    def mark(self):
        return len(self.events)

    def wait(self, test, since=0, timeout=15):
        end = time.time() + timeout
        with self.cond:
            while True:
                for t, e in self.events[since:]:
                    if test(e):
                        return t, e
                left = end - time.time()
                if left <= 0:
                    raise AssertionError("%s never saw the expected event; last: %s" % (self.name, [e for _, e in self.events[-6:]]))
                self.cond.wait(left)

    def position(self):
        t, e = [x for x in self.events if x[1]["event"] == "playback"][-1]
        return e["position"] + (0 if e["paused"] else time.time() - t)


class Cable:
    """Sits between one viewer and the server. Pull it out, and everything is swallowed without a word."""
    def __init__(self):
        self.out = False
        self.server = socket.create_server(("127.0.0.1", 0))
        self.host = "127.0.0.1:%d" % self.server.getsockname()[1]
        threading.Thread(target=self._listen, daemon=True).start()

    def _listen(self):
        while True:
            viewer, _ = self.server.accept()
            if self.out:
                continue
            server = socket.create_connection(("127.0.0.1", PORT))
            for ends in ((viewer, server), (server, viewer)):
                threading.Thread(target=self._carry, args=ends, daemon=True).start()

    def _carry(self, a, b):
        try:
            while data := a.recv(65536):
                if not self.out:
                    b.sendall(data)
        except OSError:
            pass
        if not self.out:
            for s in (a, b):
                s.close()


def film_folder(tmp):
    """Stands in for film/: a script that answers whatever the app sends."""
    folder = os.path.join(tmp, "film")
    os.makedirs(os.path.join(folder, "scripts"))
    with open(os.path.join(folder, "scripts", "sofa.lua"), "w") as f:
        f.write("""mp.register_script_message('state', function(json)
            mp.commandv('script-message', 'sofa-app', '{"action":"echo","data":' .. json .. '}')
        end)""")
    return folder


def users(names, **want):
    def test(e):
        if e["event"] != "users":
            return False
        seen = {u["name"]: u for u in e["users"]}
        return set(seen) == set(names) and all(u.get(k) == v for u in seen.values() for k, v in want.items())
    return test


def what_goes_wrong(a, tmp):
    """Each problem must arrive as a clear code, because the app has to explain it to a person."""
    broken = os.path.join(tmp, "broken.mkv")
    with open(broken, "w") as f:
        f.write("this is no film " * 999)
    cases = {
        "player_missing": [Viewer("NoPlayer", a, tmp, room="wrong", mpv=os.path.join(tmp, "no-mpv.exe"))],
        "file_unreadable": [Viewer("NoFile", a, tmp, room="wrong", video=os.path.join(tmp, "gone.mkv")),
                            Viewer("Broken", a, tmp, room="wrong", video=broken)],
        "server_unreachable": [Viewer("NoServer", a, tmp, host="127.0.0.1:18"),
                               Viewer("NoInternet", a, tmp, host="no-such-host.invalid:8997")],
    }
    try:
        for code, some in cases.items():
            for v in some:
                v.wait(lambda e: e["event"] == "error", timeout=30)
                assert [e["code"] for _, e in v.events if e["event"] == "error"] == [code], (v.name, v.events)
                if v.name != "Broken":            # that one stays, because the app can load another film
                    v.p.wait(15)
    finally:
        for some in cases.values():
            for v in some:
                stop(v)


def stop(v):
    if os.name != "nt":
        try:
            os.killpg(v.p.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
    else:
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(v.p.pid)], capture_output=True)


def mpvs_of(name):
    """Windows: the mpv programs that this viewer started, found by the script argument each test mpv has."""
    import win32com.client
    rows = win32com.client.GetObject("winmgmts:").ExecQuery("select ProcessId, CommandLine from Win32_Process where Name = 'mpv.exe'")
    return [r.ProcessId for r in rows if ("--script-opts=viewer=%s-%d" % (name, os.getpid())) in (r.CommandLine or "")]


def is_playing(e): return e["event"] == "playback" and not e["paused"]
def is_paused(e): return e["event"] == "playback" and e["paused"]


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--syncplay", default=os.path.join(HERE, "..", "vendor", "syncplay"))
    p.add_argument("--mpv", default="mpv")
    p.add_argument("--bridge", help="the packed bridge from installer/out/bridge, in place of the Python file")
    p.add_argument("--video", required=True)
    p.add_argument("--port", type=int, default=PORT, help="another one for each test that runs at the same time")
    a = p.parse_args()
    a.syncplay, a.video = os.path.abspath(a.syncplay), os.path.abspath(a.video)
    globals()["PORT"] = a.port
    if os.name == "nt":
        from winjob import end_together
        end_together()
    tmp = tempfile.mkdtemp(prefix="sofa-test-")
    passed = False
    print("logs:", tmp)
    server = subprocess.Popen([sys.executable, os.path.join(a.syncplay, "syncplayServer.py"), "--port", str(PORT), "--ipv4-only"],
                              stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT)
    time.sleep(2)
    viewers, wrong = [], []

    def look_for_problems():
        try:
            what_goes_wrong(a, tmp)
        except Exception as e:
            wrong.append(e)
    problems = threading.Thread(target=look_for_problems, daemon=True)
    problems.start()                              # at the same time, to save half a minute

    def ok(text): print("  ok  " + text)

    try:
        cable = Cable()
        folder = film_folder(tmp)
        alex, mia, theo = viewers = [Viewer("Alex", a, tmp, film_folder=folder), Viewer("Mia", a, tmp), Viewer("Theo", a, tmp, host=cable.host)]
        everyone = ["Alex", "Mia", "Theo"]
        for v in viewers:
            v.wait(lambda e: e["event"] == "connection" and e["online"], timeout=30)
            v.wait(users(everyone, sameFile=True), timeout=30)
        ok("three viewers in one room, everyone has the same file")

        for v in viewers:
            v.send("ready", value=True)
        for v in viewers:
            v.wait(users(everyone, ready=True))
        ok("ready status reaches everyone")
        for v in viewers:
            v.wait(lambda e: e["event"] == "player_ready", timeout=30)
        time.sleep(1.5)
        for v in viewers:
            assert not [e for _, e in v.events if is_playing(e)], "the film started before anybody pressed play"
        ok("nothing plays before somebody presses play")

        marks = [v.mark() for v in viewers]
        alex.send("play")
        for v, m in zip(viewers, marks):
            v.wait(is_playing, m)
        time.sleep(4)
        spread = max(v.position() for v in viewers) - min(v.position() for v in viewers)
        assert spread < 1.6, "too far apart: %.2f s" % spread
        ok("one presses play, all play (positions %.2f s apart)" % spread)

        marks = [v.mark() for v in viewers]
        t0 = time.time()
        mia.send("pause")
        slowest = max(v.wait(is_paused, m)[0] for v, m in zip(viewers, marks)) - t0
        ok("one pauses, all pause (after %.2f s at most)" % slowest)
        slowest = max(v.wait(lambda e: e["event"] == "pause" and e["paused"] and e["by"] == "Mia" and e["me"] == (v is mia) and e["position"] > 0, m)[0]
                      for v, m in zip(viewers, marks)) - t0
        ok("and everybody knows who it was (after %.2f s at most)" % slowest)

        marks = [v.mark() for v in viewers]
        theo.send("seek", position=60)
        for v, m in zip(viewers, marks):
            v.wait(lambda e: e["event"] == "playback" and abs(e["position"] - 60) < 2, m)
            v.wait(lambda e: e["event"] == "jump" and abs(e["position"] - 60) < 2 and e["by"] == "Theo" and e["me"] == (v is theo), m)
        ok("one jumps, all jump, and everybody knows who it was")

        m = mia.mark()
        alex.send("chat", text="Grüße vom Sofa 🍿")
        mia.wait(lambda e: e["event"] == "chat" and e["from"] == "Alex" and e["text"] == "Grüße vom Sofa 🍿", m)
        ok("chat arrives, with umlauts and emoji")

        m = mia.mark()
        alex.send("signal", kind="react", data="popcorn")
        mia.wait(lambda e: e["event"] == "signal" and e["kind"] == "react" and e["data"] == "popcorn" and e["from"] == "Alex", m)
        time.sleep(0.5)
        assert not [e for _, e in mia.events[m:] if e["event"] == "chat"], "signal leaked into the chat"
        ok("reactions arrive and stay out of the chat")

        marks = [v.mark() for v in viewers]
        mia.send("play")
        for v, m in zip(viewers, marks):
            v.wait(is_playing, m)
        ok("another person can carry on")

        marks = [v.mark() for v in viewers]
        t0 = time.time()
        cable.out = True                              # no goodbye at all
        for v, m in zip((alex, mia), marks):
            t, e = v.wait(lambda e: e["event"] == "user_gone" and e["name"] == "Theo", m, timeout=30)
            assert e["reason"] == "lost", e
            v.wait(is_paused, m)
        ok("Theo's cable is pulled: noticed after %.1f s, film pauses, reason is 'lost'" % (t - t0))
        theo.wait(lambda e: e["event"] == "connection" and not e["online"], marks[2], timeout=30)
        theo.wait(is_paused, marks[2], timeout=3)
        ok("Theo's own film does not go on alone")
        spot = alex.position()
        marks = [v.mark() for v in viewers]
        cable.out = False
        for v, m in zip((alex, mia), marks):
            v.wait(users(everyone), m, timeout=40)
        theo.wait(lambda e: e["event"] == "player_ready", marks[2], timeout=10)
        time.sleep(1.5)
        assert all(abs(v.position() - spot) < 1 for v in viewers), ("moved", spot, [v.position() for v in viewers])
        assert not [e for v, m in zip(viewers, marks) for _, e in v.events[m:] if is_playing(e)], "the film started by itself"
        ok("Theo comes back by himself, to the same spot, and the film waits")
        marks = [v.mark() for v in viewers]
        alex.send("play")
        for v, m in zip(viewers, marks):
            v.wait(is_playing, m, timeout=20)
        ok("and the film carries on for all three")

        for state in ({"text": "Häß, \"日本\" 😀 {\\an8}"}, {"text": "second"}):
            m = alex.mark()
            alex.send("film", state=state)
            alex.wait(lambda e: e["event"] == "film" and e["action"] == "echo" and e["data"] == state, m, timeout=5)
        ok("the app and our script in mpv can talk")

        m = alex.mark()
        time.sleep(1)
        lena = Viewer("Lena", a, tmp)
        viewers.append(lena)
        lena.wait(is_playing, timeout=30)
        time.sleep(4)
        assert not [e for _, e in alex.events[m:] if is_paused(e)], "a late guest paused the film for everybody"
        assert abs(lena.position() - alex.position()) < 1.6, "late guest is at the wrong spot"
        ok("Lena joins in the middle: film keeps running, she lands at the right spot (%.2f s apart)" % abs(lena.position() - alex.position()))

        # Somebody's computer crashed, the film is paused, and they come back. Ben has a much shorter film.
        marks = [v.mark() for v in viewers]
        mia.send("pause")       # one after the other: Syncplay can lose the second of two commands in the same moment
        for v, m in zip(viewers, marks):
            v.wait(is_paused, m)
        mia.send("seek", position=100)
        for v, m in zip(viewers, marks):
            v.wait(lambda e: is_paused(e) and abs(e["position"] - 100) < 3, m)
        time.sleep(0.5)
        spot = alex.position()
        short = os.path.join(tmp, "short.mkv")
        subprocess.run(["ffmpeg", "-v", "error", "-i", a.video, "-t", "30", "-c", "copy", short], check=True)
        marks = [v.mark() for v in viewers]
        nora, ben = Viewer("Nora", a, tmp), Viewer("Ben", a, tmp, video=short)
        guests = [nora, ben]
        viewers += guests
        for v in guests:
            v.wait(lambda e: e["event"] == "player_ready", timeout=30)
        time.sleep(1.5)
        moved = [e for v, m in zip(viewers, marks) for _, e in v.events[m:] if e["event"] == "playback" and abs(e["position"] - spot) > 1.5]
        assert not moved, "a guest moved the paused film for everybody: %s" % moved[:3]
        assert abs(nora.position() - spot) < 1, "Nora is not where the others are"
        marks = [v.mark() for v in viewers]
        mia.send("play")
        for v, m in list(zip(viewers, marks))[:-2]:
            v.wait(is_playing, m)
        time.sleep(1.5)
        assert spot < alex.position() < spot + 5 and abs(nora.position() - alex.position()) < 1.6, "the film does not go on from the same spot"
        for v in guests:
            v.send("quit")
            v.p.wait(10)
            viewers.remove(v)
        marks = [v.mark() for v in viewers]
        mia.send("play")
        for v, m in zip(viewers, marks):
            v.wait(is_playing, m)
        ok("guests join a paused film: nobody is moved, and it goes on from the same spot")

        # The film ends, then the next episode. Theo picks another file first, then the right one again.
        marks = [v.mark() for v in viewers]
        mia.send("seek", position=176)
        end = time.time() + 20
        while not [e for v, m in zip(viewers, marks) for _, e in v.events[m:] if e["event"] == "ended"]:
            assert time.time() < end, "nobody noticed the end of the film"      # the first one stops the others
            time.sleep(0.05)
        for v, m in zip(viewers, marks):
            v.wait(is_paused, m)
        assert all(v.p.poll() is None for v in viewers), "the end of the film must not end a bridge"
        ok("the film ends: it stops for everybody and nobody is thrown out")

        other = os.path.join(tmp, "episode 5.mkv")
        shutil.copyfile(a.video, other)
        marks = [v.mark() for v in viewers]
        theo.send("load", file=other, from_start=True)
        theo.wait(lambda e: e["event"] == "player_ready", marks[2], timeout=20)
        for v, m in zip(viewers, marks):
            v.wait(lambda e: e["event"] == "playback" and e["paused"] and e["position"] < 2, m)
        alex.wait(lambda e: e["event"] == "users" and [u["sameFile"] for u in e["users"] if u["name"] == "Theo"] == [False], marks[0])
        time.sleep(1)
        assert not [e for v, m in zip(viewers, marks) for _, e in v.events[m:] if is_playing(e) or e["event"] == "ended"], "loading a film started it"
        ok("Theo loads another film: back to the beginning, still stopped, the others see the difference")
        m = theo.mark()
        theo.send("load", file=os.path.join(tmp, "gone.mkv"))
        assert theo.wait(lambda e: e["event"] == "error", m)[1]["code"] == "file_unreadable"
        marks = [v.mark() for v in viewers]
        theo.send("load", file=a.video, from_start=True)
        theo.wait(lambda e: e["event"] == "player_ready", marks[2], timeout=20)
        theo.send("ready", value=True)
        alex.send("play")
        for v, m in zip(viewers, marks):
            v.wait(is_playing, m)
        time.sleep(2)
        spread = max(v.position() for v in viewers) - min(v.position() for v in viewers)
        assert spread < 1.6, "too far apart after loading: %.2f s" % spread
        ok("and all four play the next film together (%.2f s apart)" % spread)

        m = alex.mark()
        theo.send("quit")
        _, e = alex.wait(lambda e: e["event"] == "user_gone" and e["name"] == "Theo", m)
        assert e["reason"] == "left", e
        ok("Theo leaves on purpose: reason is 'left'")

        m = alex.mark()
        mia.p.kill()
        _, e = alex.wait(lambda e: e["event"] == "user_gone" and e["name"] == "Mia", m, timeout=30)
        assert e["reason"] == "lost", e
        ok("Mia's app crashes: reason is 'lost'")
        if os.name == "nt":
            assert mpvs_of("Alex"), "this check can't see any mpv"
            assert not mpvs_of("Mia"), "Mia's film window is still there after the crash"
            ok("and her film window is gone too")
        problems.join()
        assert not wrong, wrong[0]
        ok("no player, no film, broken film, no server, no internet: each has its own clear code")
        print("ALL PASSED")
        passed = True
    finally:
        for v in viewers:
            stop(v)
        server.kill()
        if passed:    # the logs only matter when something went wrong
            time.sleep(1)
            for log in LOGS:
                log.close()
            shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
