#!/usr/bin/env python3
"""
Our script on top of the film, in a real mpv window: everything is pressed with mpv's own mouse and keys.

  python film/test_film.py --mpv mpv

No Syncplay and no app here. Pictures for comparing with design/*.png go to film/pictures.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "vendor", "syncplay"))
from syncplay.vendor.python_mpv_jsonipc.python_mpv_jsonipc import MPV   # noqa: E402  the one Syncplay uses

PICTURES = os.path.join(HERE, "pictures")


def words(file):
    """The words on top of the film, as the app sends them."""
    text = open(os.path.join(HERE, "..", "app", "src", "shared", file), encoding="utf-8").read()
    text = text[text.index("words: {"):]
    return dict(re.findall(r"^\s+(\w+): '([^']*)',$", text[:text.index("},")], re.M))


WORDS, GERMAN = words("texts.ts"), words("texts.de.ts")
NAMES = {"en": "English", "de": "German", "ja": "Japanese", "fr": "French"}


def state(**more):
    return {
        "words": WORDS, "title": "Harbour of Paper Birds", "episode": "Episode 4", "online": True, "solo": False, "quiet": False, "light": False,
        "people": [{"look": 0, "wears": 0, "plate": "Alex", "away": False}, {"look": 3, "wears": 3, "plate": "Mia", "away": False},
                   {"look": 4, "wears": 1, "plate": "Jonas", "away": False}, {"look": 2, "wears": 2, "plate": "Theo", "away": False}],
        "chat": [{"n": 1, "who": "Mia", "ink": "9DB8FF", "text": "the lighthouse!!"},
                 {"n": 2, "who": "Jonas", "ink": "FFD23F", "text": "no spoilers, Theo"},
                 {"n": 3, "who": "Theo", "ink": "FFB48C", "text": "I said nothing"}],
        "pop": None, "card": None, "languages": {"audio": None, "sub": None, "home": ["en"], "names": NAMES}, **more}


def solo(**more):
    return state(**{"solo": True, "people": [], "chat": [], **more})


REASONS = [("snacks", "Snacks"), ("toilet", "Toilet break"), ("phone", "Phone call"), ("what", "Wait, what happened?")]
BREAKS = [{"id": "break5", "label": "5 minute break"}, {"id": "break10", "label": "10 minute break"}]
PAUSED = {"title": "Alex is getting snacks", "text": "The film is stopped for everyone at 00:09.", "shrinks": True, "picture": None, "breaks": BREAKS, "rest": None,
          "choices": [{"id": i, "label": label, "on": i == "snacks"} for i, label in REASONS],
          "buttons": [{"id": "carry_on", "label": "Carry on together", "main": True}]}
BREAK = {**PAUSED, "breaks": [], "choices": PAUSED["choices"][:3], "rest": {"time": "04:59", "less": True, "more": True},
         "buttons": [{"id": "back", "label": "I am back", "main": True}, {"id": "carry_on", "label": "Carry on together", "main": False}]}
# The longest words there are, in two rows each
TALLEST = {**BREAK, "title": "Bartholomäus S. telefoniert", "text": "Wir sind ein Stück zurückgegangen. Der Film wartet bei 1:08:42.",
           "choices": [{"id": i, "label": label, "on": i == "phone"} for i, label in (("snacks", "Snacks"), ("toilet", "Klopause"), ("phone", "Telefon"))],
           "buttons": [{"id": "back", "label": "Ich bin wieder da", "main": True}, {"id": "carry_on", "label": "Zusammen weiterschauen", "main": False}]}
LOST = {"breaks": [], "rest": None, "title": "Theo lost connection", "text": "The film is stopped for everyone at 00:09.", "shrinks": False, "picture": "cable", "choices": [],
        "buttons": [{"id": "wait", "label": "Wait for Theo", "main": True}, {"id": "without", "label": "Watch without Theo", "main": False}]}


def make_film(folder):
    """30 seconds with chapters, two spoken languages and five kinds of subtitles."""
    def path(name): return os.path.join(folder, name)
    with open(path("chapters.txt"), "w") as f:
        f.write(";FFMETADATA1\n")
        for title, a, b in (("Opening", 0, 3), ("Part one", 3, 14), ("Part two", 14, 27), ("Ending", 27, 30)):
            f.write("[CHAPTER]\nTIMEBASE=1/1\nSTART=%d\nEND=%d\ntitle=%s\n" % (a, b, title))
    with open(path("a.srt"), "w") as f:
        f.write("1\n00:00:00,000 --> 00:00:30,000\nThe birds only come back\nwhen everyone is home.\n")
    subs = [("ger", "Signs & Songs"), ("ger", "Full"), ("eng", "English"), ("fre", ""), ("eng", "Commentary")]
    command = ["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x6E5FA8:size=1280x720:rate=24", "-f", "lavfi", "-i", "sine",
               "-i", path("chapters.txt")] + [x for _ in subs for x in ("-i", path("a.srt"))]
    command += ["-map", "0:v", "-map", "1:a", "-map", "1:a"] + [x for i in range(len(subs)) for x in ("-map", "%d:s" % (i + 3))]
    command += ["-map_metadata", "2", "-t", "30", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", "-c:s", "srt",
                "-metadata:s:a:0", "language=jpn", "-metadata:s:a:1", "language=ger"]
    for i, (lang, title) in enumerate(subs):
        command += ["-metadata:s:s:%d" % i, "language=" + lang, "-metadata:s:s:%d" % i, "title=" + title]
    subprocess.run(command + ["-disposition:s:0", "default", path("film.mkv")], check=True)
    return path("film.mkv")


def stage(width, height):
    """Windows: an invisible window for mpv, that never takes the keyboard or the mouse from somebody who works here."""
    if os.name != "nt":
        return {"geometry": "%dx%d" % (width, height)}
    import win32api, win32con, win32gui
    made, ready = [], threading.Event()

    def run():
        kind = win32gui.WNDCLASS()
        kind.lpszClassName, kind.lpfnWndProc = "sofa-stage-%d" % id(made), win32gui.DefWindowProc
        c = win32con
        style = c.WS_EX_LAYERED | c.WS_EX_TRANSPARENT | c.WS_EX_NOACTIVATE | c.WS_EX_TOOLWINDOW
        made.append(win32gui.CreateWindowEx(style, win32gui.RegisterClass(kind), None, c.WS_POPUP, 0, 0, width, height, 0, 0, win32api.GetModuleHandle(None), None))
        win32gui.SetLayeredWindowAttributes(made[0], 0, 0, c.LWA_ALPHA)
        win32gui.ShowWindow(made[0], c.SW_SHOWNOACTIVATE)
        ready.set()
        win32gui.PumpMessages()
    threading.Thread(target=run, daemon=True).start()
    ready.wait(5)
    return {"wid": str(made[0])}


class Film:
    def __init__(self, a, folder, film, first=None, size=(1280, 720)):
        self.said, self.film = [], film
        self.mpv = MPV(mpv_location=a.mpv, config_dir=HERE, **stage(*size), hidpi_window_scale="no", ao="null", pause="yes", keep_open="always", hr_seek="always", log_file=os.path.join(folder, "mpv.log"),
                       force_window="yes", idle="yes")
        self.mpv.bind_event("client-message", lambda e: self.hear(json.loads(e["args"][1])) if e["args"][0] == "sofa-app" else None)
        self.wait(lambda: self.get("osd-width"))
        self.mpv.command("keybind", "F24", "script-message-to sofa where")
        if first:
            self.show(first)
        self.open(film)

    def hear(self, said):
        if said["action"] == "where":
            self.now = said["data"]
        else:
            self.said.append(said)

    def open(self, film):
        self.mpv.command("loadfile", film)
        self.wait(lambda: self.get("duration") and self.get("path") == film)
        time.sleep(0.3)

    def get(self, name): return self.mpv.command("get_property", name)
    def set(self, name, value):
        for _ in range(5):
            self.mpv.command("set_property", name, value); time.sleep(0.1)
            if name != "time-pos" or not self.get("pause"):
                return
            # Right after loading, mpv 0.37 on a slow computer can land on the next key frame instead, at 10.42.
            # And while it is still jumping, it only says where it wants to go
            self.wait(lambda: not self.get("seeking"))
            if near(self.get("time-pos"), value, 0.1):
                return time.sleep(0.27)     # the buttons look at the time four times a second
        raise AssertionError("mpv does not go to %s" % value)
    def key(self, *names):
        for name in names:
            self.mpv.command("keypress", name)
        self.where()        # the answer comes after all of these keys
        time.sleep(0.12)    # for what mpv still has to do

    def wait(self, test, seconds=8):
        end = time.time() + seconds
        while True:
            found = test()
            if found:
                return found
            if time.time() > end:
                raise AssertionError("this never happened")
            time.sleep(0.03)

    def show(self, new):
        self.mpv.command("script-message-to", "sofa", "state", json.dumps(new, ensure_ascii=False))
        time.sleep(0.08)

    def where(self):
        """Asks with a key, because keys wait in a line. A plain message overtakes them when mpv is slow."""
        self.now = None
        self.mpv.command("keypress", "F24")
        return self.wait(lambda: self.now)

    def move(self, x, y): self.mpv.command("mouse", int(x), int(y)); time.sleep(0.06)
    def wake(self): self.move(500, 300); self.move(520, 310)

    def click(self, name):
        """Presses a button, and returns what the app hears about it."""
        self.wake()
        x, y, *_ = self.where()["hits"][name]
        self.said.clear()
        self.move(x, y)
        self.key("MBTN_LEFT")
        return list(self.said)

    def picture(self, name):
        time.sleep(0.1)
        self.mpv.command("screenshot-to-file", os.path.join(PICTURES, name + ".png"), "window")
        time.sleep(0.05)

    def close(self):
        try:
            self.mpv.command("quit")
        except Exception:
            pass


def same(a, b):
    """No difference that anybody could see. On Linux, mpv rounds a little differently in every frame."""
    a, b = (subprocess.run(["ffmpeg", "-v", "error", "-i", os.path.join(PICTURES, name + ".png"), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                           check=True, capture_output=True).stdout for name in (a, b))
    return a == b or len(a) == len(b) and max(abs(x - y) for x, y in zip(a, b)) <= 6


HEAVY = ["scale", "dscale", "dither", "correct-downscaling", "linear-downscaling", "sigmoid-upscaling", "hdr-compute-peak"]


def near(a, b, by=0.6): return abs(a - b) < by


def buttons(f, ok):
    f.set("time-pos", 9)
    for i in range(1, 6):
        assert f.click("react%d" % i) == [{"action": "react", "data": i}], i
        assert f.click("react%d" % i) == [], "two at once"
        time.sleep(0.75)
    assert f.click("back") == [{"action": "back"}]
    ok("reactions, one at a time, and back to the sofa")

    f.click("play"); assert not f.get("pause")
    f.click("play"); assert f.get("pause")
    f.set("time-pos", 9)
    f.click("more"); f.wait(lambda: near(f.get("time-pos"), 19))
    f.click("less"); f.wait(lambda: near(f.get("time-pos"), 9))
    f.click("less"); f.wait(lambda: near(f.get("time-pos"), 0))
    for _ in range(4):
        f.click("more")
    f.wait(lambda: near(f.get("time-pos"), 29))
    time.sleep(0.3)
    assert not f.get("eof-reached"), "+10 near the end must not finish the film for everybody"
    ok("play, pause, 10 seconds back and forward, but never past the end")

    f.wake()
    x, y, *_ = f.where()["hits"]["timeline"]
    f.click("timeline"); f.wait(lambda: near(f.get("time-pos"), 14, 1.5))
    before = f.get("time-pos")
    f.mpv.command("keydown", "MBTN_LEFT")
    for step in range(0, 200, 20):
        f.move(x + step, y)
    assert near(f.get("time-pos"), before), "the film must wait until the mouse is let go"
    f.picture("3-dragging")
    f.mpv.command("keyup", "MBTN_LEFT")
    f.wait(lambda: f.get("time-pos") > before + 3)
    ok("click and pull on the timeline: one jump, when the mouse is let go")

    f.wake(); x, y, *_ = f.where()["hits"]["back"]
    f.move(640, 300); time.sleep(3.5)
    assert f.get("window-dragging") and not f.where()["awake"]
    f.said.clear(); f.key("MBTN_LEFT"); f.said.clear()   # the mouse did not move: this only wakes the buttons
    time.sleep(3.5); f.move(x, y)
    assert not f.get("window-dragging"), "the first click would move the window"
    f.key("MBTN_LEFT"); assert {"action": "back"} in f.said
    time.sleep(3.5); assert f.get("window-dragging")
    f.said.clear(); f.key("MBTN_LEFT")
    assert f.said == [] and f.where()["awake"], "a button that nobody sees must not do anything"
    ok("hidden buttons do nothing, and the first click presses a button instead of moving the window")

    f.click("sound"); assert f.get("mute")
    f.click("sound"); assert not f.get("mute")
    f.click("fullscreen"); assert f.get("fullscreen")
    f.click("fullscreen"); assert not f.get("fullscreen")
    ok("sound and full screen")


def keys(f, ok):
    f.set("time-pos", 9)
    f.key("SPACE"); f.wait(lambda: not f.get("pause"))
    f.key("SPACE"); f.wait(lambda: f.get("pause"))
    f.set("time-pos", 9)
    f.key("RIGHT"); f.wait(lambda: near(f.get("time-pos"), 19))
    f.key("LEFT"); f.wait(lambda: near(f.get("time-pos"), 9))
    f.key("RIGHT", "RIGHT", "LEFT", "RIGHT"); f.wait(lambda: near(f.get("time-pos"), 29)); f.set("time-pos", 9)
    f.key("DOWN", "DOWN"); f.wait(lambda: f.get("volume") == 90)
    f.picture("3-volume")
    f.key("UP", "UP", "UP"); assert f.get("volume") == 100
    f.key("m"); assert f.get("mute")
    f.key("m"); f.key("f"); assert f.get("fullscreen")
    f.key("ESC"); assert not f.get("fullscreen")
    before = [f.get(n) for n in ("speed", "time-pos", "sid", "aid", "loop-file", "contrast", "pause", "sub-delay")]
    f.key("q", "Q", "]", "[", "{", ".", ",", "j", "l", "L", "1", "2", "z", "x", "s", "`", "#", "9", "Ctrl+c", "Shift+RIGHT", "PGUP", "DEL", "POWER")
    assert [f.get(n) for n in ("speed", "time-pos", "sid", "aid", "loop-file", "contrast", "pause", "sub-delay")] == before
    ok("the few keys that work, and all others do nothing")

    f.key("ENTER")
    f.key("f", "SPACE", "ä", "ß", "m")      # mpv keeps only seven waiting keys
    f.key("日", "😀", "KP5", "BS", "BS")
    w = f.where()
    assert w["typing"] and w["draft"] == "f äßm日", w["draft"]
    assert f.get("pause") and not f.get("mute") and not f.get("fullscreen"), "letters must not press buttons"
    f.key("HOME", "X", "DEL", "END", "LEFT", "Y")
    f.picture("3-typing")
    f.key("ESC")
    w = f.where()
    assert not w["typing"] and w["draft"] == "X äßmY日", w["draft"]
    f.key("ENTER"); f.said.clear(); f.key("ENTER")
    assert f.said == [{"action": "chat", "data": "X äßmY日"}], f.said
    f.key("ENTER"); f.said.clear(); f.key("SPACE", "ENTER")
    assert f.said == [] and not f.where()["typing"]
    f.click("write")
    for _ in range(32):    # mpv keeps only seven waiting keys, and drawing without a graphics card is slow
        f.key(*"01234")
    assert len(f.where()["draft"]) == 150
    f.picture("3-typing-long")
    assert f.click("send")[0]["action"] == "chat"
    ok("writing with umlauts and emoji, 150 letters at most")

    f.show(state(card=PAUSED)); f.key("TAB")
    assert f.where()["focus"] == "card:snacks", "a card comes first"
    f.picture("3b-keyboard")
    f.key("Shift+TAB"); f.key("TAB", "TAB"); f.said.clear(); f.key("ENTER")
    assert {"action": "card", "data": "toilet"} in f.said, f.said
    seen = set()
    for _ in range(40):
        f.mpv.command("keypress", "TAB"); time.sleep(0.02)
    for _ in range(25):
        f.key("TAB"); seen.add(f.where()["focus"])
    assert {"back", "play", "sound", "sub", "audio", "chat", "fullscreen", "write", "send", "react1", "card:carry_on"} <= seen, seen
    f.key("ESC"); assert f.where()["focus"] == ""
    ok("everything can be reached with Tab")


def languages(f, ok, other):
    def now(): return [next((t.get("title") or t.get("lang") for t in f.get("track-list") if t["type"] == kind and t.get("selected")), None) for kind in ("audio", "sub")]
    f.wait(lambda: now() == ["jpn", "English"])
    ok("the first time: subtitles in the language of the computer, not only the signs")
    f.click("sub"); f.picture("3d-subtitles")
    assert f.click("option1") == [{"action": "language", "data": {"kind": "sub", "off": True}}], "off is the first one"
    f.wait(lambda: now() == ["jpn", None]); f.click("sub")
    assert f.click("option3") == [{"action": "language", "data": {"kind": "sub", "lang": "de", "title": "Full"}}]
    f.wait(lambda: now() == ["jpn", "Full"])
    f.click("audio"); f.picture("3d-language")
    assert f.click("option2") == [{"action": "language", "data": {"kind": "audio", "lang": "de"}}]
    f.wait(lambda: now() == ["ger", "Full"])
    f.click("sub"); assert f.click("option1") == [{"action": "language", "data": {"kind": "sub", "off": True}}]
    f.wait(lambda: now() == ["ger", None])
    ok("choosing subtitles and spoken language")

    base = state()["languages"]
    for want, get in (({"audio": {"lang": "de", "title": None}, "sub": {"lang": "de", "title": "Full"}}, ["ger", "Full"]),
                      ({"sub": {"lang": "de", "title": None}}, ["jpn", "Full"]),
                      ({"sub": {"off": True}}, ["jpn", None]),
                      ({"sub": {"lang": "fr", "title": None}}, ["jpn", "fre"]),
                      ({"home": ["de", "en"]}, ["jpn", "Full"]),
                      ({"audio": {"lang": "de", "title": None}, "home": ["de", "en"]}, ["ger", "Signs & Songs"]),
                      ({"home": ["ja", "en"], "audio": {"lang": "xx", "title": None}}, ["jpn", "Signs & Songs"])):
        f.show(state(languages={**base, **want}))
        for film in (other, f.film):
            f.open(film)
        try:
            f.wait(lambda: now() == get)
        except AssertionError:
            raise AssertionError((want, now()))
    ok("the next film starts with the languages of the last one")


def cards(f, ok):
    f.set("time-pos", 9)
    f.show(state(card=PAUSED)); f.wake(); f.picture("3b-pause")
    assert not f.get("sub-visibility"), "letters would stick out behind the card"
    assert f.click("card:phone") == [{"action": "card", "data": "phone"}]
    assert f.click("card:carry_on") == [{"action": "card", "data": "carry_on"}]
    assert f.click("card:break5") == [{"action": "card", "data": "break5"}]
    f.show(state(card=BREAK)); f.wake(); f.picture("3b-break")
    for name in ("less", "more", "back", "carry_on"):
        assert f.click("card:" + name) == [{"action": "card", "data": name}], name
    f.show(state(card={**BREAK, "rest": {"time": "00:42", "less": False, "more": True}}))
    assert f.click("card:less") == [] and f.click("card:more") != [], "there is less than a minute left"
    f.show(state(card={**BREAK, "title": "The break is over", "shrinks": False, "rest": {"time": "00:00", "less": False, "more": True}, "buttons": PAUSED["buttons"]}))
    f.wake(); f.picture("3b-break-over")
    f.show(state(card=LOST)); f.wake(); f.picture("4-lost")
    assert f.click("card:without") == [{"action": "card", "data": "without"}]
    assert f.click("card:wait") == [{"action": "card", "data": "wait"}]
    waiting = {**LOST, "buttons": [{"id": "wait", "label": "Waiting for Theo", "main": True, "off": True}, LOST["buttons"][1]]}
    f.show(state(card=waiting)); assert f.click("card:wait") == []
    ok("the cards and their buttons")

    f.show(state(card=LOST)); time.sleep(5.6)
    w = f.where(); assert not w["awake"] and "card:wait" in w["hits"], "this one waits for an answer"
    f.show(state(card={**PAUSED, "title": "Mia paused for everyone"})); time.sleep(4)
    assert "card" in f.where()["hits"]
    time.sleep(1.6)
    w = f.where(); assert w["small"] and not w["hits"], w
    assert f.get("sub-visibility")
    f.picture("3b-small")
    f.wake(); assert "card:carry_on" in f.where()["hits"], "the mouse brings it back"
    f.show(state(card={**BREAK, "title": "Mia is on the phone"}))
    for left in range(29):    # the app sends the time every second. That must not wake anything
        f.show(state(card={**BREAK, "title": "Mia is on the phone", "rest": {"time": "04:%02d" % (58 - left), "less": True, "more": True}})); time.sleep(0.15)
    w = f.where(); assert w["small"] and not w["hits"], w
    f.picture("3b-break-small")
    ok("a pause card gets out of the way, one that asks something does not")

    f.show(state(online=False, card={**LOST, "title": "You lost connection", "buttons": []}))
    f.click("play"); f.key("SPACE", "RIGHT"); f.click("more"); f.click("timeline")
    assert f.get("pause") and near(f.get("time-pos"), 9), "alone, without the others"
    f.click("react1"); f.key("ENTER"); f.key("h", "i"); f.said.clear(); f.key("ENTER")
    heard, w = list(f.said), f.where()
    assert heard == [] and w["draft"] == "hi", ("nobody would get it", heard, w["draft"], w["typing"], w["focus"])
    f.key("ESC")
    f.picture("4-me")
    ok("without a connection nobody can go on alone")


def quiet(f, ok):
    """What happens while nobody touches the mouse."""
    f.set("time-pos", 9); f.wake()
    time.sleep(2); assert f.where()["awake"]
    time.sleep(1.4)
    w = f.where(); assert not w["awake"] and not w["hits"], w
    assert f.get("sub-pos") == 100
    f.picture("3-quiet")
    ok("the buttons go away after three seconds, and the subtitles move back down")

    nasty = "{\\an8\\fs200}Look \\N at that endlessendlessendlessendlessendlessendlessword and 日本語, that is it 🍿"
    lines = [*state()["chat"], {"n": 4, "who": "Theo", "ink": "FFB48C", "text": nasty}]
    f.show(state(chat=lines)); f.picture("3c-new-message")
    assert not same("3-quiet", "3c-new-message")
    for i, (kind, who) in enumerate(((2, "Alex"), (5, "Mia"), (1, "Bartholomäus"))):
        f.show(state(chat=lines, pop={"n": i + 1, "kind": kind, "who": who}))
    time.sleep(0.8); f.picture("3c-reaction")
    time.sleep(1.8); f.picture("3c-reaction-gone")
    time.sleep(3.6); f.picture("3-quiet-again")
    assert same("3-quiet", "3-quiet-again"), "something is still on the film"
    ok("messages and reactions show up without the mouse, and go again")

    f.wake(); f.click("chat"); f.show(state(chat=[*lines[1:], {"n": 5, "who": "Mia", "ink": "9DB8FF", "text": "hidden"}]))
    assert "write" not in f.where()["hits"]; f.wake(); f.picture("3-no-chat")
    f.click("chat"); assert "write" in f.where()["hits"]
    ok("the chat can be switched off")


def alone(f, ok):
    """Nothing about friends, and everything else works the same."""
    f.show(solo())
    f.set("time-pos", 9); f.wake()
    hits = {name for name, h in f.where()["hits"].items() if h[2]}
    assert hits == {"timeline", "less", "more", "play", "back", "fullscreen", "audio", "sub", "sound"}, hits
    f.picture("10-alone")
    f.click("play"); assert not f.get("pause")
    f.click("play"); assert f.get("pause")
    f.click("more"); f.wait(lambda: near(f.get("time-pos"), 19))
    f.click("less"); f.wait(lambda: near(f.get("time-pos"), 9))
    ok("only the buttons that somebody alone needs")

    f.said.clear()
    f.key("ENTER", "h", "i", "ENTER")
    assert not f.where()["typing"] and not [s for s in f.said if s["action"] == "chat"], f.said
    f.key("SPACE"); assert not f.get("pause"), "space has to play, not to write"
    f.key("SPACE"); assert f.get("pause")
    ok("no chat to fall into with the Enter key")

    f.click("sub"); f.picture("10-alone-menu")
    assert f.click("option1") == [{"action": "language", "data": {"kind": "sub", "off": True}}]
    f.wake(); time.sleep(3.5); f.picture("10-alone-quiet")
    assert not f.where()["hits"]
    ok("the menus work, and a stopped film is only a picture")


def light(f, ok):
    """Help for a slow computer. It has to go back to exactly how it was."""
    def now(): return {name: f.get(name) for name in HEAVY}
    before = now()
    assert before["scale"] == "ewa_lanczossharp", before
    f.show(state(light=True, quiet=True))
    fast = now()
    assert fast["scale"] == fast["dscale"] == "bilinear" and not any(fast[name] not in (False, "no", "bilinear") for name in HEAVY), fast
    f.show(state(light=True, quiet=True, chat=[])); assert now() == fast
    f.open(f.film); assert now() == fast, "the next film forgot it"
    f.set("time-pos", 9); time.sleep(3.5); f.picture("5-light")
    start = time.time()
    f.show(state(light=True, quiet=True, chat=[], pop={"n": 1, "kind": 5, "who": "Mia"})); time.sleep(0.4); f.picture("5-light-reaction")
    time.sleep(0.5); f.picture("5-light-reaction-later")
    if time.time() - start < 2:    # without a graphics card a picture takes so long that the reaction is over
        assert same("5-light-reaction", "5-light-reaction-later"), "it moves"
    assert not same("5-light", "5-light-reaction")
    time.sleep(2.2); f.picture("5-light-gone"); assert same("5-light", "5-light-gone")
    f.show(state()); assert now() == before, now()
    f.show(state(chat=[])); assert now() == before
    ok("help for a slow computer: the picture is easier to draw, nothing moves, and all of it goes back")


def skipping(f, ok):
    """Only chapters with a clear name can be skipped."""
    def chapters(*names):
        f.set("chapter-list", [{"title": title, "time": at} for title, at in names])
    def offered(): return "skip" in f.where()["hits"]
    f.set("time-pos", 1); f.wake(); f.picture("6-skip")
    assert f.click("skip") == []; f.wait(lambda: near(f.get("time-pos"), 3, 0.2))
    f.set("time-pos", 9); f.wake(); assert not offered()
    f.set("time-pos", 28); f.wake()
    assert f.click("skip") == [{"action": "finish"}] and near(f.get("time-pos"), 28), "the app ends the episode for everybody"
    chapters(("A", 0), ("Ending", 15), ("Preview", 24))
    f.set("time-pos", 16)
    assert f.click("skip") == []; f.wait(lambda: near(f.get("time-pos"), 24, 0.2))
    ok("skipping the opening and the ending")

    for name in ("OP", "Opening", "opening 2", "[OP]", "Opening: Paper Moon", "OP1 - Lighthouse", "Intro", "Title Sequence", "Vorspann", "オープニング",
                 "ED", "Ending", "End Credits", "Outro", "ED2", "Abspann", "Closing Credits", "エンディング"):
        chapters((name, 0), ("Part one", 15)); f.set("time-pos", 1); f.wake()
        assert offered(), name
    for name in ("Opening Scene", "Ending Scene", "The End", "Operation", "Edward", "Chapter 1", "Part A", "Introduction", "Credit where it is due", "", "12"):
        chapters((name, 0), ("Part one", 15)); f.set("time-pos", 1); f.wake()
        assert not offered(), name
    chapters(("Intro", 0), ("OP", 15), ("A", 25)); f.set("time-pos", 1); f.wake()
    assert not offered(), "with a real opening, the intro is a part of the story"
    ok("knows the usual names, and never guesses")

    chapters(("OP", 0), ("A", 25)); f.set("time-pos", 0); time.sleep(3.5)
    assert not offered(), "nothing comes up over a still picture"
    f.set("pause", False); time.sleep(0.4)
    w = f.where(); assert "skip" in w["hits"] and not w["awake"], w
    f.picture("6-skip-alone")
    f.set("time-pos", 11); time.sleep(0.4); assert not offered()
    f.wake(); assert offered(); f.set("pause", True); f.set("time-pos", 1)
    f.show(state(card=PAUSED)); f.wake(); assert not offered(), "the card is more important"
    f.show(state(online=False)); f.wake(); assert not offered(), "alone, without the others"
    f.show(state()); f.key("TAB")
    for _ in range(40):
        if f.where()["focus"] == "skip": break
        f.key("TAB")
    f.key("ENTER"); f.wait(lambda: near(f.get("time-pos"), 25, 0.2))
    ok("comes by itself for ten seconds, then only with the mouse, and also works with the keyboard")


def sizes(a, tmp, film, ok):
    """Nothing is cut off and nothing covers something else, from a small window to a 4K TV."""
    many = [{"look": i % 5, "wears": i % 4, "plate": n, "away": i == 6} for i, n in enumerate(["Bartholomäus", "Mia", "Jonas", "Theo", "Lena", "Ben", "Offline", "Nora"])]
    long = {**PAUSED, "title": "Bartholomäus is getting snacks", "text": "The film is stopped for everyone at 1:08:42."}
    for w, h in ((640, 360), (640, 480), (900, 640), (1920, 804), (3840, 2160)):
        f = Film(a, tmp, film, state(people=many, card=long, title="The Extremely Long Title of a Film That Nobody Can Remember Anyway, Part Two"), (w, h))
        try:
            f.set("time-pos", 9); f.wake()
            f.picture("size-%dx%d" % (w, h))
            apart(f, w, h)
            f.show(state(people=many, words=GERMAN, title="Der außergewöhnlich lange Titel eines Films, den sich niemand merken kann", episode="Staffel 2, Folge 14"))
            f.set("time-pos", 1); f.wake()
            f.picture("size-%dx%d-german" % (w, h))
            assert "skip" in apart(f, w, h)
            f.show(state(people=many, words=GERMAN, card=TALLEST)); f.wake()
            f.picture("size-%dx%d-break" % (w, h))
            f.wake(); x, y, _, bw, bh = f.where()["hits"]["card"]
            beside = subprocess.run(["ffmpeg", "-v", "error", "-i", os.path.join(PICTURES, "size-%dx%d-break.png" % (w, h)), "-vf", "crop=2:%d:%d:%d" % (bh * 0.9, x + bw / 2 + 2, y - bh * 0.45),
                                     "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
            assert len(beside) > 100 and max(beside[0::3]) - min(beside[0::3]) < 12, "letters stick out of the card at %d x %d" % (w, h)
            assert {"card:less", "card:more", "card:snacks", "card:phone", "card:back", "card:carry_on"} <= set(apart(f, w, h))
            f.show(solo(words=GERMAN, title="Der außergewöhnlich lange Titel eines Films, den sich niemand merken kann")); f.wake()
            f.picture("size-%dx%d-alone" % (w, h))
            apart(f, w, h, 9)
        finally:
            f.close()
    ok("from 640 to 3840 pixels everything is there, in both languages")


def apart(f, w, h, buttons=16):
    f.wake()    # a 4K picture can take longer than the buttons stay
    hits = {n: v for n, v in f.where()["hits"].items() if v[2]}
    for name, (x, y, _, bw, bh) in hits.items():
        assert bw / 2 <= x + 1 and x + bw / 2 <= w + 1 and bh / 2 <= y + 1 and y + bh / 2 <= h + 1, (w, name, x, y)
        for name2, (x2, y2, _, bw2, bh2) in hits.items():
            assert name == name2 or abs(x - x2) + 2 >= (bw + bw2) / 2 or abs(y - y2) + 2 >= (bh + bh2) / 2, "at %d x %d, %s covers %s" % (w, h, name, name2)
    assert len(hits) >= buttons, hits.keys()
    return hits


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--mpv", default="mpv")
    p.add_argument("--only", nargs="*", default=[], help="only these parts, one after the other: buttons keys languages cards quiet alone light skipping sizes")
    a = p.parse_args()
    os.makedirs(PICTURES, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix="sofa-film-")
    film = make_film(tmp)
    other = os.path.join(tmp, "other.mkv")
    shutil.copy(film, other)
    print("logs:", tmp)
    failed = []

    def run(test):
        def ok(text): print("  ok  " + text, flush=True)
        folder = os.path.join(tmp, test.__name__)
        os.makedirs(folder)
        f = None
        try:
            if test is sizes:
                return sizes(a, folder, film, ok)
            f = Film(a, folder, film, state())
            test(f, ok, *([other] if test is languages else []))
            wrong = [line for line in open(os.path.join(folder, "mpv.log"), encoding="utf-8", errors="replace")
                     if "[e][sofa" in line or "[f][sofa" in line or "Error opening memory font" in line]    # not every mpv can read every font format
            assert not wrong, wrong[:3]
        except Exception:
            failed.append(test.__name__)
            print("FAILED %s\n%s" % (test.__name__, traceback.format_exc()), flush=True)
        finally:
            if f:
                f.close()

    # Each test has its own film window, so they can run side by side
    threads = [threading.Thread(target=run, args=(t,), name=t.__name__) for t in (buttons, keys, languages, cards, quiet, alone, light, skipping, sizes) if not a.only or t.__name__ in a.only]
    for t in threads:
        t.start()
        if a.only:
            t.join(120)
    for t in threads:
        t.join(120)
    failed += [t.name for t in threads if t.is_alive() and t.name not in failed]    # not finished is not passed
    print("ALL PASSED" if not failed else "FAILED: " + ", ".join(failed), flush=True)
    time.sleep(0.5)
    if not failed:    # the logs only matter when something went wrong
        shutil.rmtree(tmp, ignore_errors=True)
    os._exit(1 if failed else 0)
