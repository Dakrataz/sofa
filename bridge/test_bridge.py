#!/usr/bin/env python3
"""
End-to-end test of the bridge: a local Syncplay server, three viewers, three real mpv.

  python bridge/test_bridge.py --mpv mpv --video test/test.mkv

mpv runs without picture and sound here, so this also works on a build server.
"""
import argparse
import json
import os
import signal
import subprocess
import sys
import tempfile
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
PORT = 18999


class Viewer:
    def __init__(self, name, a, tmp):
        self.name, self.events, self.cond = name, [], threading.Condition()
        self.log = open(os.path.join(tmp, name + ".log"), "w", encoding="utf-8")
        self.p = subprocess.Popen(
            [sys.executable, os.path.join(HERE, "sofa_bridge.py"), "--syncplay", a.syncplay,
             "--config-dir", os.path.join(tmp, name), "--host", "127.0.0.1:%d" % PORT, "--name", name,
             "--room", "friday-anime", "--mpv", a.mpv, "--file", a.video,
             "--mpv-arg=--vo=null", "--mpv-arg=--ao=null", "--mpv-arg=--no-config"],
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


def users(names, **want):
    def test(e):
        if e["event"] != "users":
            return False
        seen = {u["name"]: u for u in e["users"]}
        return set(seen) == set(names) and all(u.get(k) == v for u in seen.values() for k, v in want.items())
    return test


def end_together():
    """Windows: whatever this test started ends with it. When Mia's app "crashes", her mpv has no living parent
    any more, so taskkill /T can't find it and it would run forever. Linux kills the process group instead."""
    import win32api
    import win32job
    job = win32job.CreateJobObject(None, "")
    info = win32job.QueryInformationJobObject(job, win32job.JobObjectExtendedLimitInformation)
    info["BasicLimitInformation"]["LimitFlags"] |= win32job.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    win32job.SetInformationJobObject(job, win32job.JobObjectExtendedLimitInformation, info)
    win32job.AssignProcessToJobObject(job, win32api.GetCurrentProcess())
    job.Detach()    # Python must not close it: that would end this test too, before it reports its result.
                    # Windows closes it once this process is really gone.


def is_playing(e): return e["event"] == "playback" and not e["paused"]
def is_paused(e): return e["event"] == "playback" and e["paused"]


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--syncplay", default=os.path.join(HERE, "..", "vendor", "syncplay"))
    p.add_argument("--mpv", default="mpv")
    p.add_argument("--video", required=True)
    p.add_argument("--skip-frozen", action="store_true", help="skip the slow test of a silently dead line")
    a = p.parse_args()
    a.syncplay, a.video = os.path.abspath(a.syncplay), os.path.abspath(a.video)
    if os.name == "nt":
        end_together()
    tmp = tempfile.mkdtemp(prefix="sofa-test-")
    print("logs:", tmp)
    server = subprocess.Popen([sys.executable, os.path.join(a.syncplay, "syncplayServer.py"), "--port", str(PORT), "--ipv4-only"],
                              stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT)
    time.sleep(2)
    viewers = []

    def ok(text): print("  ok  " + text)

    try:
        alex, mia, theo = viewers = [Viewer(n, a, tmp) for n in ("Alex", "Mia", "Theo")]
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

        marks = [v.mark() for v in viewers]
        theo.send("seek", position=60)
        for v, m in zip(viewers, marks):
            v.wait(lambda e: e["event"] == "playback" and abs(e["position"] - 60) < 2, m)
        ok("one jumps, all jump")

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

        if not a.skip_frozen and hasattr(signal, "SIGSTOP"):
            marks = [alex.mark(), mia.mark()]
            t0 = time.time()
            os.killpg(theo.p.pid, signal.SIGSTOP)     # like pulling the network cable: no goodbye at all
            for v, m in zip((alex, mia), marks):
                t, e = v.wait(lambda e: e["event"] == "user_gone" and e["name"] == "Theo", m, timeout=30)
                assert e["reason"] == "lost", e
                v.wait(is_paused, m)
            ok("Theo's line dies: noticed after %.1f s, film pauses, reason is 'lost'" % (t - t0))
            marks = [alex.mark(), mia.mark()]
            os.killpg(theo.p.pid, signal.SIGCONT)
            for v, m in zip((alex, mia), marks):
                v.wait(users(everyone), m, timeout=40)
            ok("Theo comes back by himself")
            marks = [v.mark() for v in viewers]
            alex.send("play")
            for v, m in zip(viewers, marks):
                v.wait(is_playing, m, timeout=20)
            ok("and the film carries on for all three")

        m = alex.mark()
        time.sleep(1)
        lena = Viewer("Lena", a, tmp)
        viewers.append(lena)
        lena.wait(is_playing, timeout=30)
        time.sleep(4)
        assert not [e for _, e in alex.events[m:] if is_paused(e)], "a late guest paused the film for everybody"
        assert abs(lena.position() - alex.position()) < 1.6, "late guest is at the wrong spot"
        ok("Lena joins in the middle: film keeps running, she lands at the right spot (%.2f s apart)" % abs(lena.position() - alex.position()))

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
        print("ALL PASSED")
    finally:
        for v in viewers:
            if os.name != "nt":
                try:
                    os.killpg(v.p.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
            else:
                subprocess.run(["taskkill", "/F", "/T", "/PID", str(v.p.pid)], capture_output=True)
        server.kill()


if __name__ == "__main__":
    main()
