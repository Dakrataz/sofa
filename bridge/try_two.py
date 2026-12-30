#!/usr/bin/env python3
"""
Try it with a real film: two viewers on this PC, side by side, in a secret room on a public server.

  python bridge/try_two.py                 asks for the film
  python bridge/try_two.py "D:\\film.mkv"

Close both film windows to end it.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import uuid

HERE = os.path.dirname(os.path.abspath(__file__))
WINDOWS_MPV = r"C:\Program Files\MPV Player\mpv.exe"


def ask_for_film():
    import tkinter
    from tkinter import filedialog
    root = tkinter.Tk()
    root.withdraw()
    root.attributes("-topmost", True)
    film = filedialog.askopenfilename(title="Choose a film", filetypes=[("Films", "*.mkv *.mp4"), ("All files", "*.*")])
    root.destroy()
    return film


def report(name, bridge):
    """Reads everything a bridge says and prints what matters to a person."""
    names = {}
    for line in bridge.stdout:
        e = json.loads(line)
        if e["event"] == "users":
            names.update((u["name"], u["shown"]) for u in e["users"])
        if e["event"] == "player_ready":
            print(name + ": film is loaded")
        elif e["event"] == "connection":
            print(name + (": connected" if e["online"] else ": disconnected"))
        elif e["event"] == "user_gone":
            print("%s sees: %s %s" % (name, names.get(e["name"]), "left" if e["reason"] == "left" else "lost connection"))
        elif e["event"] == "log" and e.get("critical"):
            print(name + ": " + e["text"])


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("film", nargs="?")
    p.add_argument("--mpv", default=WINDOWS_MPV if os.path.exists(WINDOWS_MPV) else shutil.which("mpv"))
    p.add_argument("--host", default="syncplay.pl:8997")
    a = p.parse_args()
    film = os.path.abspath(a.film or ask_for_film() or sys.exit("No film chosen."))
    if not os.path.isfile(film):
        sys.exit("There is no such file: " + film)
    if not a.mpv:
        sys.exit("mpv was not found. Give its path with --mpv")

    room = "sofa-" + uuid.uuid4().hex[:12]                       # anybody who knows the name can join
    folder = os.path.join(tempfile.gettempdir(), "sofa-try")     # kept, so mpv prepares the graphics card only once
    bridges = []
    # Mia is muted, or you would hear everything twice
    for name, extra in (("Alex", ["--geometry=48%+0+100"]), ("Mia", ["--geometry=48%-0+100", "--mute=yes"])):
        own = os.path.join(folder, name)
        for sub in ("mpv", "shaders"):
            os.makedirs(os.path.join(own, sub), exist_ok=True)
        options = ["--config-dir=" + os.path.join(own, "mpv"), "--gpu-shader-cache-dir=" + os.path.join(own, "shaders"),
                   "--log-file=" + os.path.join(own, "mpv.log"), "--hwdec=auto", "--profile=high-quality", "--title=" + name] + extra
        log = open(os.path.join(own, "bridge.log"), "w", encoding="utf-8")
        bridges.append(subprocess.Popen(
            [sys.executable, os.path.join(HERE, "sofa_bridge.py"), "--config-dir", own, "--host", a.host, "--name", name,
             "--room", room, "--mpv", a.mpv, "--file", film] + ["--mpv-arg=" + o for o in options],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=log, text=True, encoding="utf-8"))
        threading.Thread(target=report, args=(name, bridges[-1]), daemon=True).start()
    print("Logs are in", folder)
    print("Wait for both films to load, click one and press space. Close both windows to end.")
    try:
        for b in bridges:
            b.wait()
    except KeyboardInterrupt:
        for b in bridges:
            b.stdin.close()                                      # the bridge says goodbye and closes mpv
        for b in bridges:
            b.wait(15)


if __name__ == "__main__":
    main()
