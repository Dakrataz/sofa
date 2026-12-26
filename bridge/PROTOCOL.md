# Bridge protocol 1

Start one bridge per viewer. It connects, joins the room and starts mpv with the file, paused.

```
python bridge/sofa_bridge.py --config-dir <folder> --host syncplay.pl:8997 --name Alex --room friday-anime \
  --mpv <path to mpv> --file <video> \
  --hidden --mpv-arg=--config-dir=<our mpv folder>
```

`--hidden` keeps the film out of sight until the `window` command: minimized, silent and not in the taskbar.

`--syncplay` points to another Syncplay folder (default `vendor/syncplay`), `--password` is for a private server.
stdout carries only JSON, one object per line. stderr is Syncplay's own text: write it to a log file.

## Events (stdout)

| event | fields | meaning |
|---|---|---|
| `started` | `protocol` | the bridge runs |
| `connection` | `online` | your own connection to the server. It reconnects by itself |
| `player_ready` | | mpv has loaded the file and follows the room. Again after each new file |
| `ended` | | the film reached its end and stopped. Everybody is paused a moment later. Not every viewer gets this: the first one stops the others |
| `error` | `code` | something a person has to know, see below |
| `users` | `users`: list of `name`, `me`, `ready`, `file` (`name`, `duration` in seconds, or null), `sameFile` (true, false, or null if unknown) | everybody in the room, on every change |
| `playback` | `paused`, `position` in seconds | on pause and play, and once per second while playing |
| `chat` | `from`, `me`, `text` | also shown by Syncplay on top of the film |
| `signal` | `from`, `me`, `kind`, `data` | app signals from others, and your own echoed back. Never shown as chat |
| `user_gone` | `name`, `reason`: `left` or `lost` | both also pause the film for everyone |
| `log` | `level`, `text`, maybe `critical` | for the log file and for real errors. Don't build features on its text |

**Error codes**

| code | what happened | the bridge |
|---|---|---|
| `player_missing` | there is no mpv at this path | ends |
| `player_failed` | mpv did not start or stopped answering | ends |
| `file_unreadable` | the film is gone or broken | ends if it was the first film and the file is not there, otherwise waits for `load` |
| `server_unreachable` | no answer from the server, or no internet: the bridge can't tell which | ends |

## Commands (stdin)

| command | example |
|---|---|
| ready | `{"cmd":"ready","value":true}` |
| play, pause | `{"cmd":"play"}` for everyone |
| seek | `{"cmd":"seek","position":522}` for everyone |
| chat | `{"cmd":"chat","text":"the lighthouse!!"}` |
| signal | `{"cmd":"signal","kind":"react","data":"popcorn"}` |
| window | `{"cmd":"window","visible":true,"fullscreen":true,"at":[1280,720]}` shows the hidden film, with sound. `at` is a point on the screen it should open on, in real pixels. `"visible":false` hides and mutes it again |
| load | `{"cmd":"load","file":"<video>","from_start":true}` opens another film. With `from_start` the room goes back to 0:00 first, without it the new film opens where the room is |
| users | `{"cmd":"users"}` sends the list again |
| quit | `{"cmd":"quit"}` says goodbye, closes mpv, ends. Closing stdin does the same |

Closing the film window ends the bridge too, and the others get `user_gone` with `left`.

Send `pause` and `seek` one after the other, and wait for `playback` in between. Syncplay can lose the second of two
commands that arrive in the same moment. After `ended` this matters most: a film that still plays when the room jumps
to 0:00 would just go on from there.

Names are unique on the whole server, not just in the room. The second "Alex" becomes "Alex_". So the app sends the
real name along with `look`.

Who joins follows the room and can't move it until their film has arrived at the same spot. If their film is too short
for that spot, they only follow, until the room is somewhere their film reaches.

A signal travels as a chat message, so `kind` and `data` together must stay under about 130 characters.
A friend with plain Syncplay would see it as odd text.

Signals the app uses: `look` with `[name, character, watching]` (sent on joining, when somebody new appears, and when
the film opens or closes; it can arrive a second before its sender is in `users`), `count` (start of the countdown),
`ended` (the film is over, back to the sofa). Planned: `react`, `reason` (why somebody paused).

## Tested so far

On Linux with Python 3.13, mpv 0.37 and a local server: everything in `test_bridge.py`, plus keyboard pause,
chat typed in mpv, and showing the hidden window.

On Windows 11 with Python 3.12, mpv 0.42 and a graphics card (RTX 2070): everything in `test_bridge.py` except the
silently dead line, plus keyboard pause and two 4K windows on `syncplay.pl:8997`. With the app: two film windows on two
screens, the end of the film, the next episode, closing the film and coming back.

**Not tested yet: Wayland, uosc's timeline, a silently dead line on Windows, a screen in HDR mode. `--hidden`, `load`,
`at` and `ended` have not run on Linux yet.**

## Good to know on Windows

- `--hidden` works: no flash, no stolen keyboard focus. mpv ignores `--show-in-taskbar=no` when it starts minimized, so
  the bridge sets it a moment later.
- When the film is shown on a chosen screen, a small window is visible for 30 to 80 ms before it fills the screen. In
  the other order mpv opens it on the wrong screen.
- A film window that opens visibly takes the keyboard. If somebody is typing, their Enter opens the chat in the film,
  and then space writes a space instead of starting the film. One more reason to start hidden.
- The first film of a kind on a PC with `profile=high-quality` stands still for one to two seconds right after play,
  because mpv prepares the graphics card. That viewer then stays behind: Syncplay ignores less than 1.3 s. The app
  avoids it by letting mpv play one second in an invisible window first (`app/src/main/warmup.ts`). The result stays in
  the shader folder (`--gpu-shader-cache-dir`, must exist).
- If the bridge crashes, Windows closes its mpv too (`winjob.py`).
