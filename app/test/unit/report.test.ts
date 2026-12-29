/** The report may be shown to anybody. So this plays a whole evening with made-up names, and looks for every one of them. */
import { expect, it } from 'vitest'
import { report, type Facts } from '../../src/shared/report.ts'

const facts: Facts = { version: '0.3.0', system: 'Windows 10.0.22631', threads: 16, memory: 32, screens: ['3840x2160 at 150%'], light: false, language: 'de' }

const SECRETS = [
  'Wilhelmina', 'Bartholomew', 'Zoë', 'paper-crane-12', 'crane', 'Harbour', 'Lighthouse', 'Birds', 'jsmith', 'Users', '/films', 'secret plan', 'pizza',
  'enough', 'vote', '192.168.7.13', 'syncplay.pl', '8997', 'hunter2', 'D:/', 'C:', '/home', 'S3SS10N', '.mkv', 'Opening of', 'Signs by', 'My mic',
]
const time = '2026-12-26T19:30:15'
const at = (from: string, text: string): string => `${time}.123Z ${from.padEnd(8)} ${text}`
const event = (e: Record<string, unknown>): string => at('bridge', JSON.stringify(e))
const film = 'D:/films/Harbour of Paper Birds - 04.mkv'

const EVENING = [
  at('app', 'Sofa 0.3.0 starts on win32'),
  at('app', `starting the bridge: C:/Users/jsmith/bridge.exe --name Wilhelmina --room paper-crane-12 --password hunter2 ${film}`),
  at('app', 'warm-up for 3840x2160: ended (0)'),
  at('app', `warm-up for 3840x2160, light: could not start C:/Users/jsmith/mpv.exe`),
  at('app', 'an invite was clicked'),
  at('app', 'Wilhelmina has a secret plan'),
  event({ event: 'started', file: film }),
  event({ event: 'log', level: 'info', text: 'Attempting to connect to syncplay.pl:8997 (192.168.7.13)' }),
  event({ event: 'log', level: 'info', text: 'Successfully connected to server' }),
  event({ event: 'log', level: 'info', text: "<Bartholomew> has joined the room: 'paper-crane-12'" }),
  event({ event: 'log', level: 'info', text: 'Rewinded due to time difference with Bartholomew' }),
  event({ event: 'connection', online: true }),
  event({ event: 'player_ready' }),
  event({ event: 'signal', from: 'Bartholomew', me: false, kind: 'look', data: ['Bartholomew', 1, 1, 'S3SS10N', '0.2.0', 2, 0, 1, 3, 'S3SS10N'] }),
  event({ event: 'signal', from: 'Zoë', me: false, kind: 'look', data: ['Zoë', 1, 0, 'S3SS10N', 'Wilhelmina', 2, 1] }),
  event({ event: 'signal', from: 'Bartholomew', me: false, kind: 'vote', data: [5, 2] }),
  event({ event: 'signal', from: 'Bartholomew', me: false, kind: 'Zoë', data: 'pizza' }),
  event({ event: 'signal', from: 'Bartholomew', me: false, kind: 'reason', data: 'snacks' }),
  event({ event: 'signal', from: 'Bartholomew', me: false, kind: 'reason', data: 'pizza' }),
  event({ event: 'signal', from: 'Bartholomew', me: false, kind: 'poke', data: 'Zoë' }),
  event({ event: 'signal', from: 'Zoë', me: false, kind: 'place', data: 8997 }),
  event({ event: 'signal', from: 'Wilhelmina', me: true, kind: 'break', data: ['start', 8997] }),
  event({ event: 'pause', paused: true, by: 'Bartholomew', me: false, position: 522 }),
  event({ event: 'pause', paused: false, by: 'Wilhelmina', me: true, position: 522 }),
  event({ event: 'jump', by: 'Bartholomew_', me: false, position: 100 }),
  event({ event: 'chat', from: 'Zoë', me: false, text: 'pizza? secret plan' }),
  event({ event: 'film', action: 'chat', data: 'secret plan' }),
  event({ event: 'film', action: 'card', data: 'snacks' }),
  event({ event: 'film', action: 'card', data: 'break5' }),
  event({ event: 'film', action: 'card', data: 'pizza' }),
  event({ event: 'film', action: 'Wilhelmina', data: 1 }),
  event({ event: 'user_gone', name: 'Zoë', reason: 'lost' }),
  event({ event: 'error', code: 'server_unreachable' }),
  event({ event: 'error', code: 'Wilhelmina' }),
  event({ event: 'Lighthouse' }),
  at('bridge', '{"event":"chat","text":"pizza'),
  at('syncplay', `<Bartholomew> is playing '${film}' (23:40) in room: 'paper-crane-12'`),
  at('syncplay', 'Traceback (most recent call last):'),
  at('syncplay', '  File "/home/jsmith/sofa/bridge/sofa_bridge.py", line 470, in load'),
  at('syncplay', '  File "C:\\Users\\jsmith\\Wilhelmina.py", line 3, in pizza'),
  at('syncplay', `ValueError: cannot open ${film}`),
  at('problem', `TypeError: cannot read 'Wilhelmina' of undefined`),
  '    at step (C:/Users/jsmith/sofa/out/main/index.js:120:15)',
  '    at C:/Users/jsmith/Lighthouse.js:7:1',
  at('problem', `mpv could not read ${film}: Error: ENOENT, open '${film}'`),
  at('problem', 'could not save settings.json: Error: EPERM, C:/Users/jsmith'),
  at('problem', "could not register the links: Error: EACCES: permission denied, open '/home/jsmith/.local/share/applications/sofa-appimage.desktop'"),
  at('app', 'the bridge ended (1)'),
  at('app', 'the bridge ended (spawn C:/Users/jsmith/bridge.exe ENOENT)'),
].join('\r\n')

const MPV = [
  '[   0.002][v][cplayer] mpv v0.42.0 Copyright © 2000-2026 mpv/MPlayer/mplayer2 projects',
  '[   0.003][v][cplayer] Command line options: C:/Users/jsmith/mpv.exe D:/films/Harbour',
  '[   0.236][v][vo/gpu-next/d3d11] Device Name: NVIDIA GeForce RTX 2070',
  '[   0.237][v][vo/gpu-next/x11] Device Name: Wilhelmina PC',
  "[   0.300][v][cplayer]  (+) Audio --aid=1 --alang=ja 'Signs by Zoë' (truehd 6ch 48000Hz)",
  '[   0.310][v][cplayer] Chapter: Opening of Lighthouse',
  '[   0.520][i][vd] Using hardware decoding (d3d11va).',
  '[   0.523][i][cplayer] VO: [gpu-next] 3840x2160 d3d11[p010]',
  '[   0.530][i][cplayer] AO: [wasapi] 48000Hz 5.1(side) 6ch float (My mic)',
  '[   1.000][e][file] Cannot open file D:/films/Harbour.ass',
  '[   1.100][e][ffmpeg/video] h264: error in Lighthouse',
  '[   1.200][e][Wilhelmina] pizza',
].join('\n')

const text = report(facts, EVENING, MPV)

it('contains nothing private', () => {
  for (const secret of SECRETS) expect(text.toLowerCase(), secret).not.toContain(secret.toLowerCase())
})

it('still tells what helps', () => {
  for (const line of [
    'Sofa 0.3.0 on Windows 10.0.22631, 16 threads, 32 GB', 'Screens: 3840x2160 at 150%',
    'mpv 0.42.0', 'graphics card: NVIDIA GeForce RTX 2070', 'the hardware decodes the film (d3d11va)', 'picture: gpu-next 3840x2160 d3d11[p010]', 'sound: wasapi 48000Hz',
    'errors in file: 1', 'errors in ffmpeg: 1', 'errors in other: 1',
  ]) expect(text.split('\n'), line).toContain(line)
  const story = text.split('\n').filter((l) => l.startsWith('2026-') || l.startsWith('  in ')).map((l) => l.replace('2026-12-26 19:30:15 ', ''))
  expect(story).toEqual([
    '--- Sofa 0.3.0 starts on win32 ---', 'starting the bridge', 'warm-up for 3840x2160: 0', 'warm-up for 3840x2160, light: failed', 'an invite was clicked',
    'bridge started', 'connecting', 'connected', 'went back, because a friend was behind', 'online', 'the film is loaded',
    'friend 1: look (Sofa 0.2.0, is watching)', 'friend 2: look (is asleep)', 'friend 1: reason (snacks)', 'friend 1: reason',
    'friend 1: poke', 'friend 2: place', 'me: break', 'stopped at 08:42, by friend 1', 'goes on at 08:42, by me', 'jumped to 01:40, by friend 1', 'friend 2 wrote something',
    'pressed on the film: chat', 'pressed on the film: card snacks', 'pressed on the film: card break5', 'pressed on the film: card', 'friend 2 lost the connection',
    'PROBLEM server_unreachable', 'PROBLEM unknown', '2026-12-26 19:30:15   in sofa_bridge.py, line 470', 'PROBLEM TypeError', '  in index.js, line 120:15',
    'PROBLEM mpv could not read a video (ENOENT)', 'PROBLEM could not save (EPERM)', 'PROBLEM could not register the links (EACCES)', 'the bridge ended (1)', 'the bridge did not start (ENOENT)',
  ].map((l) => l.replace('2026-12-26 19:30:15 ', '')))
  expect(text).toContain('Left out because it could be private: 12 lines')
})

it('works without any film or log', () => {
  expect(report(facts, '', '')).toContain('Left out because it could be private: 0 lines')
})

it('stays small after a long evening', () => {
  const long = report(facts, Array.from({ length: 20_000 }, () => event({ event: 'connection', online: true })).join('\n'), '')
  expect(long.length).toBeLessThan(100_000)
})
