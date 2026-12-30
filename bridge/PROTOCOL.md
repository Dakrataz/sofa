# Bridge protocol 1

Start one bridge per viewer. It connects, joins the room and starts mpv with the file, paused.

```
python bridge/sofa_bridge.py --config-dir <folder> --host syncplay.pl:8997 --name Alex --room cozy-otter-7k3f9-m2xq8 \
  --mpv <path to mpv> --file <video> \
  --hidden --film-folder film
```

`--name` is what friends see, and `--room` is the key to everything. The server gets neither of them, see "What the server gets".
`--id` is the made-up name for the server. Leave it out and every start gets a new one. Only tests choose it.

`--solo` instead of `--host` and `--room` is for somebody who watches alone. Syncplay only works with a server, so the bridge runs
Syncplay's own one inside itself, at 127.0.0.1 with a free port. Everything else stays the same, and nothing leaves this computer.

`--hidden` keeps the film out of sight until the `window` command: minimized, silent and not in the taskbar.

`--film-folder` is our mpv folder. Its script draws everything on top of the film, so Syncplay shows nothing there itself.
Without this option Syncplay writes its messages and the chat onto the film.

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
| `users` | `users`: list of `name` (as the server knows it), `shown` (the real name, or null if unknown), `me`, `ready`, `file` (`name`, `duration` in seconds, or null), `sameFile` (true, false, or null if unknown) | everybody in the room, on every change |
| `playback` | `paused`, `position` in seconds | on pause and play, and once per second while playing |
| `pause` | `paused`, `by`, `me`, `position` | the room stopped or carries on, and who did it (`by` is null when nobody did anything yet). This is the server's word, `playback` is your own film a moment later. Also sent once after every connection |
| `jump` | `position`, `by`, `me` | somebody moved the film |
| `film` | `action`, `data` | something was pressed on top of the film, see below |
| `chat` | `from`, `me`, `text` | |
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
| film | `{"cmd":"film","state":{...}}` what to show on top of the film (`FilmState` in `app/src/shared/types.ts`). The bridge keeps the last one and sends it again after each new film |
| load | `{"cmd":"load","file":"<video>","from_start":true}` opens another film. With `from_start` the room goes back to 0:00 first, without it the new film opens where the room is |
| users | `{"cmd":"users"}` sends the list again |
| quit | `{"cmd":"quit"}` says goodbye, closes mpv, ends. Closing stdin does the same |

Closing the film window ends the bridge too, and the others get `user_gone` with `left`.

Send `pause` and `seek` one after the other, and wait for `playback` in between. Syncplay can lose the second of two
commands that arrive in the same moment. After `ended` this matters most: a film that still plays when the room jumps
to 0:00 would just go on from there.

In every event, `name`, `from` and `by` are the made-up name of the server, such as `s3f9a1c07b2e4`. It is unique on the whole server,
and gets a `_` at the end when somebody comes back while the server still has them. The real name is in `shown`, and in `look`. Two
friends may have the same one.

Who joins follows the room and can't move it until their film has arrived at the same spot. If their film is too short
for that spot, they only follow, until the room is somewhere their film reaches.

A signal travels as a chat message and is locked like one. `kind` and `data` together must stay under about 130 characters.

Signals the app uses:

- `look` with `[name, character, watching, session, version, wears, asleep, theme, turn, by, next]`. Sent on joining, when somebody
  new appears, and when one of the values changes. It can arrive a second before its sender is in `users`.
  - `session` stays the same when somebody comes back under a new name.
  - `wears` is 0 for nothing, 1 headphones, 2 bow, 3 party hat.
  - `theme` is the room everybody sits in: 0 orange, 1 rain, 2 cinema, 3 cabin. `turn` goes up by one with every change, and
    `by` is the session that changed it. The highest `turn` counts, and after a tie the larger `by`. Who comes into a room
    starts with `turn` 0, so the room stays as it is.
  - `next` is only there while "One more?" is asked. After episode 4 it is 5 for somebody who has the next one, and -5 for somebody
    who doesn't. Who doesn't send it is not asked, and nobody waits for them.
  - New values go to the end, because friends can have different versions.
- `count`: start of the countdown.
- `ended`: the film is over, back to the sofa.
- `vote` with `[episode, wish]`: 0 one more, 1 short break, 2 enough. The last one counts, until everybody who was asked and is
  awake has answered. Each app decides by itself, and all come to the same result, because the server gives everybody the same
  messages in the same order. That is why an app only counts its own answer, and its own falling asleep, once it comes back
  from the server. Never show or log this one.
- `react` with 1 to 5: heart, laughing, surprised, crying, popcorn. On top of the film and in the waiting room.
- `reason` with `snacks`, `toilet`, `phone`, `what` or `sofa`: why somebody paused. It can arrive before the pause.
- `place` with seconds: where this person stopped in the film they have open. Only sent when somebody else in the room has the
  same film open at 0:00. Without it, two friends who come back at the same moment both think the other one was there first, and
  the film starts from the beginning. The first `place` counts. Everybody who also stopped somewhere in this film takes the room
  there, but nobody who pressed "Start from the beginning".
- `break` with `[what, seconds]`. Every app counts by itself, and starts when the server passes this on.
  - `start`: a new break, only while the film is stopped.
  - `more` with 60 or -60: how much longer it gets, not how long it is then. So two people at the same moment both count.
  - `is` with what is left: for somebody who comes in during a break. Ignored by everybody who already counts.
  - `back`: the one who stopped the film is back. Nothing starts by itself, also not at 0:00.
  - "Short break" after an episode starts one of five minutes without a signal, because everybody has the same result.
- `poke` with the name of a friend on the sofa, as the server knows it. They wobble for everybody.

A version that doesn't know a signal ignores it. Versions before 1.0 are never in the same room, because they have no lock.

## What the server gets

`lock.py` sits between Syncplay and the network. It locks what the server only passes on, and opens it again on the other side:

| Syncplay's message | the server gets |
|---|---|
| name of the room | 16 bytes that are calculated from it. The way back is only trying |
| `username` | the made-up name |
| real name | locked, in `features.sofa` |
| `file` | locked, in `file.sofa`. Beside it stand an empty name and 0 for length and size. The server cuts names of files at 250 letters, but not this field |
| `Chat` | locked. That is the chat and every signal |
| position, pause, ready | as they are: the server needs them to keep everybody together |

- The key comes from the name of the room: NFC, then scrypt (`sofa room v1`, n = 2^17, r = 8, p = 1, 48 bytes). The first 32 bytes are the
  key for ChaCha20-Poly1305, the other 16 are the room for the server. scrypt takes a third of a second and 128 MB on purpose, so trying
  out names is slow. It does not save a name like "friday-anime", and the app says so.
- Everything is filled up to a fixed length first: 64 bytes for the name, 512 for the file, 240 for chat. A longer one takes the next step.
- The server counts letters. So the locked bytes are written with 32768 Chinese and Korean letters, 15 bits in each. One chat message is
  always 143 letters, and a long one becomes several.
- Chat also carries who wrote it and a number that counts up. So the server can't repeat a message or put it into somebody else's mouth.
- Whatever can't be opened is thrown away. Somebody without the key is not shown at all.
- It does not hide who talks to the server, when, and how much. And who gets to know the name of the room can also read what was sent
  before, if they kept it.

## Between the app and the film window

Both ways go through the connection to mpv that Syncplay already has. Never open a second `input-ipc-server`.

- App → film: the command `film`. The bridge passes it on as `script-message-to sofa state <json>`.
- Film → app: the script sends `script-message sofa-app <json>`, the app gets the event `film`:
  `react` (1 to 5), `back`, `finish` (skipped an ending that nothing comes after), `card` (id of the button, also `less` and `more` for the break), `chat` (text), `language` (`kind`, and `lang` with `title`, or `off`).

Play, pause, jumping, sound and full screen are not in this list. The script does them in mpv, and Syncplay notices, exactly
as with mpv's own keys.

## Tested so far

`test_bridge.py` also reads along on the way to the server and looks for every secret, lets a lying server repeat and swap
messages, and watches alone while looking at the connections of the computer.

On Linux with Python 3.13, mpv 0.37 and a local server: everything in `test_bridge.py`, plus keyboard pause,
chat typed in mpv, and showing the hidden window.

On Windows 11 with Python 3.12, mpv 0.42 and a graphics card (RTX 2070): everything in `test_bridge.py`, plus keyboard pause
and two 4K windows on `syncplay.pl:8997`. A pulled network cable is simulated there: a relay swallows everything. With the
app: two film windows on two screens, all controls, the end of the film, the next episode, closing the film and coming back.

**Not tested yet: Wayland, a real pulled cable, a screen in HDR mode. `--hidden`, `load`, `at`, `ended`, `--film-folder` and
the events and commands that belong to it have not run on Linux yet.**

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
