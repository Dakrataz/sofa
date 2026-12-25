#!/usr/bin/env python3
"""
Sofa bridge: runs an unmodified Syncplay client without its window and lets
another program drive it.

  stdout  one JSON event per line     (see PROTOCOL.md)
  stdin   one JSON command per line
  stderr  everything Syncplay prints itself (useful for a log file)

Syncplay keeps doing all of the syncing. This file only replaces its user
interface and listens in on a few of its functions.
"""
import argparse
import json
import os
import sys
import threading
import time

SIGNAL_PREFIX = "~sofa:"      # chat messages that carry app signals, never shown as chat
MAX_CHAT = 150                # limit of the public Syncplay servers

for stream in (sys.stdin, sys.stderr):
    # Windows would use an old code page here: umlauts from the app would break, emoji would crash
    stream.reconfigure(encoding="utf-8", errors="replace")
_out = sys.stdout             # keep the real stdout for JSON only
_out_lock = threading.Lock()
sys.stdout = sys.stderr       # Syncplay's own prints must not break the JSON stream


def emit(event, **data):
    line = json.dumps({"event": event, **data}, ensure_ascii=True)
    with _out_lock:
        _out.write(line + "\n")
        _out.flush()


def parse_args():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--syncplay", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "vendor", "syncplay"),
                   help="folder of the Syncplay source, version 1.7.6")
    p.add_argument("--config-dir", required=True, help="own settings folder, so a normal Syncplay install is not touched")
    p.add_argument("--host", required=True, help="server:port, such as syncplay.pl:8997")
    p.add_argument("--password", default=None)
    p.add_argument("--name", required=True)
    p.add_argument("--room", required=True)
    p.add_argument("--mpv", required=True, help="path of the mpv program")
    p.add_argument("--file", required=True, help="the video")
    p.add_argument("--mpv-arg", action="append", default=[], help="extra mpv option, can be repeated: --mpv-arg=--fs")
    return p.parse_args()


def write_settings(folder):
    """The settings nobody should have to touch."""
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, "syncplay.ini")
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join([
            "[client_settings]",
            "slowdownthreshold = 1.3",   # smallest value Syncplay allows: correct drift as early as possible
            "pauseonleave = True",        # Syncplay's default is False
            "readyatstart = False",
            "unpauseaction = Always",     # the waiting room decides who is ready, so play always means play
            "autoplayinitialstate = False",
            "sharedplaylistenabled = False",
            "forceguiprompt = False",
            "[gui]",
            "showosd = True",
            "showosdwarnings = False",
            "chatinputenabled = True",
            "chatoutputenabled = True",
            "[general]",
            "language = en",
            "checkforupdatesautomatically = False",
            "",
        ]))
    return path


def main():
    args = parse_args()
    sys.path.insert(0, os.path.abspath(args.syncplay))

    from syncplay import constants, ui
    from syncplay.ui.consoleUI import ConsoleUI
    from syncplay.ui.ConfigurationGetter import ConfigurationGetter

    settings = write_settings(args.config_dir)
    ConfigurationGetter._getConfigurationFilePath = lambda self: settings

    class BridgeUI(ConsoleUI):
        """Stands in for Syncplay's window."""

        def showMessage(self, message, noTimestamp=False, isMotd=False):
            print(message)
            emit("log", level="info", text=str(message))

        def showErrorMessage(self, message, criticalerror=False):
            print("ERROR", message)
            emit("log", level="error", text=str(message), critical=bool(criticalerror))

        def promptFor(self, prompt=">", message=""):
            return ""                       # never wait for a keyboard that is not there

        def userListChange(self):
            self._syncplayClient.showUserList()

        def showUserList(self, currentUser, rooms):
            users = []
            for user in rooms.get(currentUser.room, []):
                same = None
                if user.file and currentUser.file:
                    same = user is currentUser or bool(currentUser.isFileSame(user.file))
                users.append({
                    "name": user.username,
                    "me": user is currentUser,
                    "ready": bool(user.isReady()),
                    "file": {"name": user.file["name"], "duration": user.file["duration"]} if user.file else None,
                    "sameFile": same,
                })
            emit("users", users=users)

    bridge_ui = BridgeUI()
    ui.getUi = lambda graphical=True, passedBar=None: bridge_ui

    argv = ["sofa-bridge", "--no-gui", "--no-store", "--host", args.host, "--name", args.name,
            "--room", args.room, "--player-path", args.mpv]
    if args.password:
        argv += ["--password", args.password]
    # --pause matters: a player that starts running would start the film for the whole room when it joins
    sys.argv = argv + [args.file, "--", "--pause"] + args.mpv_arg

    # SyncplayClient must be imported after the settings are read (it installs Twisted's reactor),
    # so the listening starts from inside Syncplay's own start-up.
    original_add_client = ConsoleUI.addClient

    def add_client(self, client):
        original_add_client(self, client)
        listen_in(client, constants)

    BridgeUI.addClient = add_client

    from syncplay.clientManager import SyncplayClientManager
    SyncplayClientManager().run()


def listen_in(client, constants):
    from twisted.internet import reactor, task
    from syncplay.client import SyncplayClient, UiManager

    said_goodbye = set()
    state = {"connected": False, "playback": None}

    def wrap(owner, name, before=None, after=None):
        original = getattr(owner, name)

        def wrapped(self, *a, **k):
            if before and before(self, *a, **k) is False:
                return None
            result = original(self, *a, **k)
            if after:
                after(self, *a, **k)
            return result
        setattr(owner, name, wrapped)

    def signal(kind, data=None):
        text = SIGNAL_PREFIX + json.dumps([kind, data], separators=(",", ":"), ensure_ascii=False)
        if len(text) > MAX_CHAT:
            emit("log", level="error", text="signal too long: " + kind)
            return
        client.sendChat(text)

    # --- chat and signals ---------------------------------------------------
    def on_chat(self, username, message):
        if message.startswith(SIGNAL_PREFIX):
            try:
                kind, data = json.loads(message[len(SIGNAL_PREFIX):])
            except (ValueError, TypeError):
                return False
            if kind == "bye":
                said_goodbye.add(username)
            else:
                emit("signal", **{"from": username, "me": username == client.getUsername(), "kind": kind, "data": data})
            return False                    # keep it out of the film
        emit("chat", **{"from": username, "me": username == client.getUsername(), "text": message})
    wrap(UiManager, "showChatMessage", before=on_chat)

    # --- people leaving: on purpose, or lost? -------------------------------
    def on_remove(self, username):
        if self.userlist.isUserInYourRoom(username):
            left = username in said_goodbye
            said_goodbye.discard(username)
            emit("user_gone", name=username, reason="left" if left else "lost")
    wrap(SyncplayClient, "removeUser", before=on_remove)

    # --- own connection -----------------------------------------------------
    def set_connected(value):
        if state["connected"] != value:
            state["connected"] = value
            emit("connection", online=value)
    wrap(SyncplayClient, "connected", after=lambda self: set_connected(True))
    wrap(SyncplayClient, "_performRetryStateReset", before=lambda self: set_connected(False))

    # --- a new player follows the room first --------------------------------
    # Right after a file loads, mpv's own play state differs from the room's, and Syncplay would pass it
    # on: a friend joining late would pause the film for everybody, and "ready" would flip back.
    # So until the player has settled, report the room's state and bring mpv in line with it.
    #
    # Syncplay 1.7.6 also believes "the room is playing" until mpv is up, whatever the server says, and
    # reports that back: a slow player really does start the room. So start with "paused", and follow
    # the server even while there is no player yet.
    client._globalPaused = True

    def follow_room(self, position, paused, doSeek, setBy, messageAge):
        if not self._player:
            self._globalPaused, self._globalPosition, self._lastGlobalUpdate = paused, position, time.time()
    wrap(SyncplayClient, "updateGlobalState", before=follow_room)
    SETTLE = 0.6    # seconds for mpv to carry out the correction
    settle = {"until": None, "done": False}

    def player_settled():
        return settle["done"]

    original_update = SyncplayClient.updatePlayerStatus

    def update_player_status(self, paused, position):
        player = self._player
        if player and not getattr(player, "_fileIsLoaded", lambda: True)():
            settle.update(until=None, done=False)
        elif not settle["done"]:
            now = time.monotonic()
            if settle["until"] is None:
                settle["until"] = now + SETTLE
                if self._lastGlobalUpdate and hasattr(player, "setPosition"):
                    player.setPosition(self.getGlobalPosition())   # loading took time: catch up once
            if now >= settle["until"] and paused == self.getGlobalPaused():
                settle["done"] = True
                emit("player_ready")
        if not settle["done"] and self._lastGlobalUpdate:
            room = self.getGlobalPaused()
            if settle["until"] is not None and paused != room and hasattr(player, "_setProperty"):
                player._setProperty("pause", "yes" if room else "no")
                player._paused = room
            paused = room
        return original_update(self, paused, position)
    SyncplayClient.updatePlayerStatus = update_player_status

    # --- playback -----------------------------------------------------------
    def tick():
        if not client._player:
            return
        now = (bool(client.getPlayerPaused()), int(client.getPlayerPosition() or 0))
        if now != state["playback"]:
            state["playback"] = now
            emit("playback", paused=now[0], position=round(client.getPlayerPosition() or 0, 2))
    task.LoopingCall(tick).start(0.25, now=False)

    # --- commands -----------------------------------------------------------
    bye = {"said": False}

    def say_goodbye(*_):
        if not bye["said"] and state["connected"]:
            bye["said"] = True
            signal("bye")
    wrap(SyncplayClient, "stop", before=say_goodbye)    # also when somebody just closes the film window

    def quit_politely():
        say_goodbye()
        reactor.callLater(0.4, client.stop)       # give the goodbye time to reach the others

    def when_settled(action):
        def attempt(c, tries=0):
            if player_settled() or tries > 150:
                action(c)
            else:
                reactor.callLater(0.1, attempt, c, tries + 1)
        return attempt

    def window(c):
        # mpv starts at once (Syncplay needs it to read the file), but the app may want it out of sight
        # until the countdown is over: start with --mpv-arg=--window-minimized=yes, then use this.
        if "visible" in c:
            client._player._setProperty("window-minimized", "no" if c["visible"] else "yes")
        if "fullscreen" in c:
            client._player._setProperty("fullscreen", "yes" if c["fullscreen"] else "no")

    commands = {
        "ready": when_settled(lambda c: client.changeReadyState(bool(c.get("value", True)), True)),
        "play": when_settled(lambda c: client.setPaused(False)),
        "pause": when_settled(lambda c: client.setPaused(True)),
        "seek": when_settled(lambda c: client.setPosition(float(c["position"]))),
        "chat": lambda c: client.sendChat(str(c["text"])[:MAX_CHAT]),
        "signal": lambda c: signal(str(c["kind"]), c.get("data")),
        "window": when_settled(window),
        "users": lambda c: client.showUserList(),
        "quit": lambda c: quit_politely(),
    }

    def run(line):
        try:
            c = json.loads(line)
            commands[c["cmd"]](c)
        except Exception as e:                    # a bad command must never stop the film
            emit("log", level="error", text="command failed: {!r} ({})".format(line[:200], e))

    def read_commands():
        for line in sys.stdin:
            if line.strip():
                reactor.callFromThread(run, line)
        reactor.callFromThread(quit_politely)     # the app closed: leave the room properly

    threading.Thread(target=read_commands, daemon=True).start()
    emit("started", protocol=1)


if __name__ == "__main__":
    main()
