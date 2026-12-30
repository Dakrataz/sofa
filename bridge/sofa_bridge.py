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
import secrets
import shutil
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
        try:
            _out.write(line + "\n")
            _out.flush()
        except OSError:
            pass            # the app is gone. Closing stdin ends the bridge, and that must not fail here


def parse_args():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--syncplay", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "vendor", "syncplay"),
                   help="folder of the Syncplay source, version 1.7.6")
    p.add_argument("--config-dir", required=True, help="own settings folder, so a normal Syncplay install is not touched")
    p.add_argument("--host", help="server:port, such as syncplay.pl:8997")
    p.add_argument("--password", default=None)
    p.add_argument("--name", required=True, help="the name friends see. The server only gets a made-up one")
    p.add_argument("--id", default="s" + secrets.token_hex(6), help="the made-up name. Tests choose it themselves")
    p.add_argument("--room", help="its name is the key for everything that goes through the server")
    p.add_argument("--solo", action="store_true", help="watch alone: no server, no room, and nothing leaves this computer")
    p.add_argument("--mpv", required=True, help="path of the mpv program")
    p.add_argument("--file", required=True, help="the video")
    p.add_argument("--film-folder", help="our mpv folder: its script draws chat and cards, so Syncplay draws nothing")
    p.add_argument("--hidden", action="store_true", help="keep the film out of sight and silent until the window command")
    p.add_argument("--mpv-arg", action="append", default=[], help="extra mpv option, can be repeated: --mpv-arg=--fs")
    args = p.parse_args()
    if args.solo:
        args.host, args.room = "127.0.0.1:1", "solo"       # the port follows in serve_myself
    elif not (args.host and args.room):
        p.error("--host and --room are missing, or --solo")
    return args


def write_settings(folder, own_drawing):
    """The settings nobody should have to touch."""
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, "syncplay.ini")
    syncplay_draws = str(not own_drawing)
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
            "showosd = " + syncplay_draws,
            "showosdwarnings = False",
            "chatinputenabled = " + syncplay_draws,      # its text field would also take the Enter key
            "chatoutputenabled = " + syncplay_draws,
            "[general]",
            "language = en",
            "checkforupdatesautomatically = False",
            "",
        ]))
    return path


def fail(code):
    """Something the app has to explain to a person. Codes are fixed, see PROTOCOL.md."""
    emit("error", code=code)


def main():
    args = parse_args()
    if os.name == "nt":
        from winjob import end_together
        end_together()
    # Syncplay says nothing at all about a missing player, and waits forever for a missing film
    if not (os.path.isfile(args.mpv) or shutil.which(args.mpv)):
        fail("player_missing")
        sys.exit(3)
    if not os.path.isfile(args.file):
        fail("file_unreadable")
        sys.exit(3)
    if args.hidden:
        args.mpv_arg += ["--window-minimized=yes", "--mute=yes"]
    if args.film_folder:
        args.mpv_arg.insert(0, "--config-dir=" + os.path.abspath(args.film_folder))
    if getattr(sys, "frozen", False):          # the installed Sofa has Syncplay inside this program
        # Linux: the program finds its own libraries with this. mpv would inherit it, take them too and not start
        before = os.environ.pop("LD_LIBRARY_PATH_ORIG", None)
        os.environ.pop("LD_LIBRARY_PATH", None)
        if before:
            os.environ["LD_LIBRARY_PATH"] = before
    else:
        sys.path.insert(0, os.path.abspath(args.syncplay))

    from syncplay import constants, ui
    from syncplay.messages import getMessage
    from syncplay.ui.consoleUI import ConsoleUI
    from syncplay.ui.ConfigurationGetter import ConfigurationGetter

    lock = None
    if not args.solo:
        from lock import Lock
        lock = Lock(args.room, args.name)
    settings = write_settings(args.config_dir, bool(args.film_folder))
    ConfigurationGetter._getConfigurationFilePath = lambda self: settings

    class BridgeUI(ConsoleUI):
        """Stands in for Syncplay's window."""

        def showMessage(self, message, noTimestamp=False, isMotd=False):
            print(message)
            emit("log", level="info", text=str(message))

        def showErrorMessage(self, message, criticalerror=False):
            print("ERROR", message)
            emit("log", level="error", text=str(message), critical=bool(criticalerror))
            if criticalerror:
                fail("server_unreachable" if message == getMessage("connection-failed-notification") else "player_failed")
                # Syncplay stops now. If mpv was just starting at that moment, it never finishes stopping.
                last_resort = threading.Timer(3, os._exit, [4])
                last_resort.daemon = True
                last_resort.start()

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
                    "shown": lock.names.get(user.username) if lock else args.name,
                    "me": user is currentUser,
                    "ready": bool(user.isReady()),
                    "file": {"name": user.file["name"], "duration": user.file["duration"]} if user.file else None,
                    "sameFile": same,
                })
            emit("users", users=users)

    bridge_ui = BridgeUI()
    ui.getUi = lambda graphical=True, passedBar=None: bridge_ui

    argv = ["sofa-bridge", "--no-gui", "--no-store", "--host", args.host, "--name", args.id,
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
        if lock:
            from syncplay.protocols import SyncClientProtocol
            lock.install(client, SyncClientProtocol)
        else:
            serve_myself(client)
        listen_in(client, constants, args.hidden, bool(args.film_folder))

    BridgeUI.addClient = add_client

    from syncplay.clientManager import SyncplayClientManager
    SyncplayClientManager().run()


def serve_myself(client):
    """Syncplay only works with a server. Somebody who watches alone gets one in here, that only this computer can reach."""
    from syncplay.messages import setLanguage
    from syncplay.server import SyncFactory
    from twisted.internet import reactor
    server = SyncFactory()
    setLanguage("en")                       # the server takes the language of the computer, and the log would change with it
    port = reactor.listenTCP(0, server, interface="127.0.0.1").getHost().port
    start = client.start
    client.start = lambda host, _: start(host, port)


def screen_at(point):
    """The number mpv gives to the screen at this point (in real pixels), or None if unknown."""
    if os.name != "nt" or not point:
        return None
    import win32api
    for number, (_, _, (left, top, right, bottom)) in enumerate(win32api.EnumDisplayMonitors()):
        if left <= point[0] < right and top <= point[1] < bottom:
            return number
    return None


def listen_in(client, constants, hidden, own_drawing):
    from twisted.internet import reactor, task
    from syncplay.client import SyncplayClient, UiManager
    from syncplay.players.mpv import MpvPlayer

    said_goodbye = set()
    state = {"connected": False, "playback": None, "room_paused": None}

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
        return not own_drawing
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

    def on_connected(self):
        if state["connected"] is False and state["room_paused"] is not None:
            unsettle()                      # back again: follow the room, like somebody who just joined
            settle["wait_for_room"] = True
            state["room_paused"] = None     # tell the app once more, a lot may have happened
        set_connected(True)

    def on_lost(self):
        if state["connected"]:
            # Syncplay wants to pause here too, but it waits for a "try number 0" that Twisted never counts: the film
            # would just go on, alone.
            self.onDisconnect()
        set_connected(False)
    wrap(SyncplayClient, "connected", after=on_connected)
    wrap(SyncplayClient, "_performRetryStateReset", before=on_lost)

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
        # Who did it? Syncplay only writes that into its messages. The server sends it along right away.
        settle["wait_for_room"] = False
        me = setBy == self.getUsername()
        if doSeek:
            emit("jump", position=round(position, 2), by=setBy, me=me)
        if paused != state["room_paused"]:
            state["room_paused"] = paused
            emit("pause", paused=bool(paused), by=setBy, me=me, position=round(position, 2))
    wrap(SyncplayClient, "updateGlobalState", before=follow_room)
    # The same goes for the position: a film that was just opened is at 0:00, and Syncplay would take that for a
    # jump of this viewer and move everybody there, back to the beginning.
    SETTLE = 0.6    # seconds for mpv to carry out the correction
    CLOSE = 1.0     # seconds from the room's position that count as "there", Syncplay's own limit for a jump
    # Somebody with a shorter film may never get there. The server moves the room to whoever is furthest back, so
    # this viewer keeps reporting the room's state and has no say, until the room is at a spot this film has.
    TRIES = 5
    settle = {"until": None, "tries": 0, "done": False, "there": False, "wait_for_room": False}

    def unsettle():
        settle.update(until=None, tries=0, done=False, there=False)

    def player_settled():
        return settle["done"]

    def film_is_long_enough(self):
        file = self.userlist.currentUser.file
        length = file["duration"] if file else 0
        return not length or self.getGlobalPosition() < length - CLOSE

    original_update = SyncplayClient.updatePlayerStatus

    def update_player_status(self, paused, position):
        player = self._player
        if settle["wait_for_room"]:
            return original_update(self, paused, position)     # connected again, but the server has not told us yet
        if player and not getattr(player, "_fileIsLoaded", lambda: True)():
            unsettle()
        elif not settle["there"]:
            now = time.monotonic()
            close = not self._lastGlobalUpdate or abs(position - self.getGlobalPosition()) < CLOSE
            if settle["until"] is None or (now >= settle["until"] and not close and settle["tries"] < TRIES):
                settle.update(until=now + SETTLE, tries=settle["tries"] + 1)
                if self._lastGlobalUpdate and hasattr(player, "setPosition"):
                    player.setPosition(self.getGlobalPosition())   # loading took time: catch up
            elif now >= settle["until"] and (paused == self.getGlobalPaused() or settle["done"]):
                if close:
                    settle["there"] = paused == self.getGlobalPaused()
                elif not paused and film_is_long_enough(self):
                    # A slow disk, a little behind a film that runs. Syncplay catches up from here by itself.
                    settle["there"] = True
                    self._playerPosition = position     # as if it had been here all the time: not a jump
                if not settle["done"]:
                    settle["done"] = True
                    emit("player_ready")
                    push_film()
        if not settle["there"] and self._lastGlobalUpdate:
            room = self.getGlobalPaused()
            if settle["until"] is not None and paused != room and not settle["done"] and hasattr(player, "_setProperty"):
                player._setProperty("pause", "yes" if room else "no")
                player._paused = room
            paused, position = room, self.getGlobalPosition()
        return original_update(self, paused, position)
    SyncplayClient.updatePlayerStatus = update_player_status

    # --- our own script in mpv, which draws everything on top of the film ----
    # It uses the connection that Syncplay already has: a second one would break Syncplay.
    film = {"state": None}

    def push_film():
        if own_drawing and film["state"] is not None and client._player and settle["done"]:
            try:
                client._player._listener.mpvpipe.command("script-message-to", "sofa", "state", film["state"])
            except Exception as e:
                emit("log", level="error", text="our script in mpv does not answer: {!r}".format(e))

    def set_film(c):
        film["state"] = json.dumps(c["state"], ensure_ascii=False)
        push_film()                         # too early? Then player_ready sends the latest one

    def on_script_message(event):
        args = event.get("args") or []
        if len(args) == 2 and args[0] == "sofa-app":
            try:
                said = json.loads(args[1])
                emit("film", action=str(said["action"]), data=said.get("data"))
            except (ValueError, TypeError, KeyError) as e:
                emit("log", level="error", text="our script said something odd: {!r}".format(e))

    # --- the film itself ----------------------------------------------------
    def in_taskbar(player, yes):
        try:
            player._listener.mpvpipe.command("set_property", "show-in-taskbar", "yes" if yes else "no")
        except Exception:
            pass                            # mpv 0.37 on Linux doesn't know it, and Syncplay would close the film over an error

    def before_first_file(self):
        def on_end(event):
            if event.get("reason") == "error":
                fail("file_unreadable")
        self._listener.mpvpipe.bind_event("end-file", on_end)
        self._listener.mpvpipe.bind_event("client-message", on_script_message)
        if hidden:
            # mpv 0.42 ignores this one at the start when it starts minimized
            in_taskbar(self, False)
    wrap(MpvPlayer, "_preparePlayer", before=before_first_file)

    def on_end_of_film(self):
        if settle["there"]:
            emit("ended")
    wrap(SyncplayClient, "eofReportedByPlayer", before=on_end_of_film)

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
        # mpv starts at once (Syncplay needs it to read the file), but the app wants it out of sight until the
        # countdown is over: start with --hidden, then use this. Out of sight also means silent: somebody who
        # joins late has a film that already runs.
        def put(name, value):
            # straight to mpv: Syncplay's own queue waits between two commands, and one would see the window grow
            client._player._listener.mpvpipe.command("set_property", name, value)

        def show():
            in_taskbar(client._player, True)
            put("window-minimized", "no")
            if "fullscreen" in c:
                put("fullscreen", "yes" if c["fullscreen"] else "no")
            put("mute", "no")

        if c.get("visible") is False:
            put("mute", "yes")
            put("window-minimized", "yes")
            put("fullscreen", "no")
            in_taskbar(client._player, False)
        elif c.get("visible"):
            screen = screen_at(c.get("at"))
            if screen is None:
                show()
            else:
                put("fs-screen", str(screen))
                reactor.callLater(0.15, show)     # mpv would still use the old screen if this came at once
        elif "fullscreen" in c:
            put("fullscreen", "yes" if c["fullscreen"] else "no")

    def load(c):
        path = str(c["file"])
        if not os.path.isfile(path):
            fail("file_unreadable")
            return

        def attempt(tries=0):
            # A new file starts where the room is. So bring the room to the beginning first, and wait until
            # the server has confirmed it.
            if c.get("from_start") and client.getGlobalPosition() > 1 and tries < 30:
                reactor.callLater(0.1, attempt, tries + 1)
                return
            unsettle()
            client._player.openFile(path)
        if c.get("from_start"):
            client.setPosition(0.0)
        attempt()

    commands = {
        "ready": when_settled(lambda c: client.changeReadyState(bool(c.get("value", True)), True)),
        "play": when_settled(lambda c: client.setPaused(False)),
        "pause": when_settled(lambda c: client.setPaused(True)),
        "seek": when_settled(lambda c: client.setPosition(float(c["position"]))),
        "chat": lambda c: client.sendChat(str(c["text"])[:MAX_CHAT]),
        "signal": lambda c: signal(str(c["kind"]), c.get("data")),
        "window": when_settled(window),
        "load": lambda c: load(c),
        "film": set_film,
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
