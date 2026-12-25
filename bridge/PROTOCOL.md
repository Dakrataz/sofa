# Bridge protocol 1

Start one bridge per viewer. It connects, joins the room and starts mpv with the file, paused.

```
python bridge/sofa_bridge.py --config-dir <folder> --host syncplay.pl:8997 --name Alex --room friday-anime \
  --mpv <path to mpv> --file <video> \
  --mpv-arg=--window-minimized=yes --mpv-arg=--config-dir=<our mpv folder>
```

`--syncplay` points to another Syncplay folder (default `vendor/syncplay`), `--password` is for a private server.
stdout carries only JSON, one object per line. stderr is Syncplay's own text: write it to a log file.

## Events (stdout)

| event | fields | meaning |
|---|---|---|
| `started` | `protocol` | the bridge runs |
| `connection` | `online` | your own connection to the server. It reconnects by itself |
| `player_ready` | | mpv has loaded the file and follows the room. Again after each new file |
| `users` | `users`: list of `name`, `me`, `ready`, `file` (`name`, `duration` in seconds, or null), `sameFile` (true, false, or null if unknown) | everybody in the room, on every change |
| `playback` | `paused`, `position` in seconds | on pause and play, and once per second while playing |
| `chat` | `from`, `me`, `text` | also shown by Syncplay on top of the film |
| `signal` | `from`, `me`, `kind`, `data` | app signals from others, and your own echoed back. Never shown as chat |
| `user_gone` | `name`, `reason`: `left` or `lost` | `lost` also pauses the film for everyone |
| `log` | `level`, `text`, maybe `critical` | for the log file and for real errors. Don't build features on its text |

## Commands (stdin)

| command | example |
|---|---|
| ready | `{"cmd":"ready","value":true}` |
| play, pause | `{"cmd":"play"}` for everyone |
| seek | `{"cmd":"seek","position":522}` for everyone |
| chat | `{"cmd":"chat","text":"the lighthouse!!"}` |
| signal | `{"cmd":"signal","kind":"react","data":"popcorn"}` |
| window | `{"cmd":"window","visible":true,"fullscreen":true}` shows the hidden film window |
| users | `{"cmd":"users"}` sends the list again |
| quit | `{"cmd":"quit"}` says goodbye, closes mpv, ends. Closing stdin does the same |

Closing the film window ends the bridge too, and the others get `user_gone` with `left`.

A signal travels as a chat message, so `kind` and `data` together must stay under about 130 characters.
A friend with plain Syncplay would see it as odd text.

Suggested signals: `look` (which character, sent on joining and when somebody new appears), `count`
(start of the countdown), `react`, `reason` (why somebody paused).

## Tested so far

On Linux with Python 3.13, mpv 0.37 and a local server: everything in `test_bridge.py`, plus keyboard pause,
chat typed in mpv, and showing the hidden window.

On Windows 11 with Python 3.12, mpv 0.42 and a graphics card (RTX 2070): everything in `test_bridge.py` except the
silently dead line, plus keyboard pause and two 4K windows on `syncplay.pl:8997`.

**Not tested yet: Wayland, uosc's timeline, a silently dead line on Windows, a screen in HDR mode.**

## Good to know on Windows

- `--window-minimized=yes` works: no flash, no stolen keyboard focus. The film only shows in the taskbar.
- To show it, send `{"cmd":"window","fullscreen":true}` first and `{"cmd":"window","visible":true}` second. In one
  command a small window is visible for a moment before it fills the screen.
- A film window that opens visibly takes the keyboard. If somebody is typing, their Enter opens the chat in the film,
  and then space writes a space instead of starting the film. One more reason to start hidden.
- The first film on a PC with `profile=high-quality` can stand still for about a second right after play, because mpv
  prepares the graphics card. That viewer may then stay up to a second behind until the next pause: Syncplay ignores
  less than 1.3 s. It happens once, as long as the shader folder is kept (`--gpu-shader-cache-dir`, must exist).
- If the bridge crashes, its mpv keeps running, no longer in sync. The app has to close it.
