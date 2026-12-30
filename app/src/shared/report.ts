/**
 * A report that people can show to anybody, also in public. It does not remove private things from the logs: it is
 * written anew, and only what is listed in this file gets in. People are "friend 1", and everything that Sofa does not
 * know is left out and counted. So a sentence that nobody thought of can't bring a name along.
 */
import { clock } from './film.ts'
import { REASONS } from './types.ts'
import { tidyVersion } from './versions.ts'

export interface Facts {
  version: string
  system: string
  threads: number
  /** in GB */
  memory: number
  /** "2560x1440 at 100%" */
  screens: string[]
  light: boolean
  language: string
}

const LINES = 1500
const known = (list: readonly string[], value: unknown): string | null => list.find((item) => item === value) ?? null

const PROBLEMS = ['no_internet', 'server_unreachable', 'player_missing', 'player_failed', 'file_unreadable']
const ACTIONS = ['react', 'back', 'card', 'chat', 'language', 'finish']
const BUTTONS = ['carry_on', 'wait', 'without', 'break5', 'break10', 'less', 'more', 'back', ...REASONS]
const SIGNALS = ['look', 'count', 'ended', 'react', 'reason', 'place', 'break', 'poke']
const TROUBLE = /\b(ENOENT|ENOSPC|EACCES|EPERM|EBUSY|EPIPE|EROFS|ETIMEDOUT|ECONNREFUSED|ENOTFOUND)\b/

/** What Syncplay says, in our words */
const SAID: [RegExp, string][] = [
  [/^Attempting to connect to /, 'connecting'],
  [/^Successfully connected to server$/, 'connected'],
  [/^Connection with server lost, /, 'connection lost, trying again'],
  [/^Disconnected from server$/, 'disconnected'],
  [/^Connection with server failed$/, 'connection failed'],
  [/^Connection with server timed out$/, 'the server does not answer'],
  [/^Rewinded due to time difference /, 'went back, because a friend was behind'],
  [/^Fast-forwarded due to time difference /, 'jumped on, to catch up'],
  [/^Slowing down due to time difference /, 'plays slower for a moment, to wait for a friend'],
  [/^Reverting speed back to normal/, 'plays at normal speed again'],
  [/^mpv has not responded for /, 'mpv does not answer'],
  [/^Syncplay is not compatible with this version of mpv/, 'this mpv does not work with Syncplay'],
  [/^The reason mpv cannot start /, 'mpv does not start'],
  [/^Player failed opening file/, 'the film does not open'],
  [/^our script in mpv does not answer/, 'the buttons on the film do not answer'],
  [/^our script said something odd/, 'the buttons on the film said something odd'],
  [/^command failed/, 'a command failed'],
  [/^signal too long/, 'a message was too long'],
]

type Who = (name: unknown, me: unknown) => string

function tellEvent(e: Record<string, unknown>, who: Who): string | null {
  const at = typeof e['position'] === 'number' ? ` at ${clock(e['position'])}` : ''
  switch (e['event']) {
    case 'started':
      return 'bridge started'
    case 'player_ready':
      return 'the film is loaded'
    case 'ended':
      return 'the film is over'
    case 'connection':
      return e['online'] === true ? 'online' : 'offline'
    case 'pause':
      return `${e['paused'] === true ? 'stopped' : 'goes on'}${at}, by ${e['by'] === null ? 'nobody' : who(e['by'], e['me'])}`
    case 'jump':
      return `jumped${at.replace(' at', ' to')}, by ${e['by'] === null ? 'nobody' : who(e['by'], e['me'])}`
    case 'chat':
      return `${who(e['from'], e['me'])} wrote something`
    case 'user_gone':
      return `${who(e['name'], false)} ${e['reason'] === 'left' ? 'left' : 'lost the connection'}`
    case 'error':
      return `PROBLEM ${known(PROBLEMS, e['code']) ?? 'unknown'}`
    case 'film': {
      const action = known(ACTIONS, e['action'])
      const button = action === 'card' ? known(BUTTONS, e['data']) : null
      return action && `pressed on the film: ${action}${button ? ` ${button}` : ''}`
    }
    case 'signal': {
      const kind = known(SIGNALS, e['kind'])
      const reason = kind === 'reason' ? known([...REASONS, 'sofa'], e['data']) : null
      const look = kind === 'look' && Array.isArray(e['data']) ? (e['data'] as unknown[]) : []
      const version = tidyVersion(look[4])
      const more = [version && `Sofa ${version}`, look[2] === 1 && 'is watching', look[6] === 1 && 'is asleep', reason].filter(Boolean).join(', ')
      return kind && `${who(e['from'], e['me'])}: ${kind}${more ? ` (${more})` : ''}`
    }
    case 'log':
      return SAID.find(([words]) => typeof e['text'] === 'string' && words.test(e['text']))?.[1] ?? null
  }
  return null
}

function tellApp(text: string): string | null {
  const start = /^Sofa (\S+) starts on (win32|linux|darwin)$/.exec(text)
  if (start) return `--- Sofa ${tidyVersion(start[1])} starts on ${start[2]} ---`
  if (text === 'an invite was clicked') return text
  if (text.startsWith('starting the bridge')) return text.startsWith('starting the bridge, alone') ? 'starting the bridge, watching alone' : 'starting the bridge'
  const end = /^the bridge ended \((\d+|SIG[A-Z]+)\)$/.exec(text)
  if (end) return `the bridge ended (${end[1]})`
  if (text.startsWith('the bridge ended ')) return `the bridge did not start${trouble(text)}`
  const warm = /^warm-up for (\d+x\d+)(, light)?: (?:ended \((\d+|null)\))?/.exec(text)
  if (warm) return `warm-up for ${warm[1]}${warm[2] ?? ''}: ${warm[3] ?? 'failed'}`
  if (text.startsWith('could not ask for a new version')) return `could not ask for a new version${trouble(text)}`
  return null
}

function trouble(text: string): string {
  const code = TROUBLE.exec(text)?.[1]
  return code ? ` (${code})` : ''
}

function tellProblem(text: string): string {
  const code = known(PROBLEMS, text)
  if (code) return `PROBLEM ${code}`
  if (text.startsWith('mpv could not read ')) return `PROBLEM mpv could not read a video${trouble(text)}`
  if (text.startsWith('could not save ')) return `PROBLEM could not save${trouble(text)}`
  if (text.startsWith('could not register the links')) return `PROBLEM could not register the links${trouble(text)}`
  const kind = known(['Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError'], /^(\w+)/.exec(text)?.[1]) ?? 'unknown'
  return `PROBLEM ${kind}${trouble(text)}`
}

/** Where in our own program or in Syncplay it went wrong. Only the names of program files, never a folder. */
function tellPlace(text: string): string | null {
  const js = /\b(index)\.c?js:(\d+):(\d+)/.exec(text)
  if (js) return `  in ${js[1]}.js, line ${js[2]}:${js[3]}`
  const py = /^\s*File "(?:[^"]*[\\/])?(sofa_bridge|lock|client|protocols|server|mpv|python_mpv_jsonipc|ConsoleUI|clientManager|ConfigurationGetter|tcp|base|defer|endpoints)\.py", line (\d+)/.exec(text)
  return py ? `  in ${py[1]}.py, line ${py[2]}` : null
}

function tellFilm(log: string): string[] {
  const found = new Set<string>()
  const wrong = new Map<string, number>()
  for (const line of log.split(/\r?\n/)) {
    const m = /^\[\s*[\d.]+\]\[(\w)\]\[([^\]]+)\] (.*)$/.exec(line)
    if (!m) continue
    const [, level = '', part = '', text = ''] = m
    const version = part === 'cplayer' && /^mpv v?(\d+\.\d+(?:\.\d+)?)/.exec(text)
    const card = part.startsWith('vo/') && /^\s*(?:Device Name|GL_RENDERER)\s*[:=]\s*'?((?:NVIDIA|AMD|ATI|Radeon|Intel|Mesa|GeForce|Quadro|Microsoft Basic|llvmpipe)[\w ()./-]{0,60})/.exec(text)
    const decoder = /^Using (hardware|software) decoding(?: \(([\w-]{1,20})\))?/.exec(text)
    const picture = part === 'cplayer' && /^VO: \[([\w-]{1,12})\] (\d+x\d+)(?: => (\d+x\d+))? (\w{1,14}(?:\[\w{1,10}\])?)/.exec(text)
    const sound = part === 'cplayer' && /^AO: \[(\w{1,12})\] (\d+Hz) /.exec(text)
    if (version) found.add(`mpv ${version[1]}`)
    if (card) found.add(`graphics card: ${card[1]?.trim()}`)
    if (decoder) found.add(`the ${decoder[1]} decodes the film${decoder[2] ? ` (${decoder[2]})` : ''}`)
    if (picture) found.add(`picture: ${picture.slice(1).filter(Boolean).join(' ')}`)
    if (sound) found.add(`sound: ${sound[1]} ${sound[2]}`)
    if (level === 'e' || level === 'f') {
      const where = known(['vo', 'ao', 'vd', 'ad', 'ffmpeg', 'cplayer', 'lavf', 'mkv', 'demux', 'stream', 'file', 'sofa', 'osd', 'sub', 'ipc'], part.split('/')[0]?.replace(/_\d+$/, '')) ?? 'other'
      wrong.set(where, (wrong.get(where) ?? 0) + 1)
    }
  }
  return [...found, ...[...wrong].map(([where, n]) => `errors in ${where}: ${n}`)]
}

/** `sofa` is our own log, `mpv` the one of the last film. */
export function report(facts: Facts, sofa: string, mpv: string): string {
  const names = new Map<string, number>()
  const who: Who = (name, me) => {
    if (me === true) return 'me'
    // Somebody who comes back is "Theo_" on the server for a while
    const key = String(name).replace(/_+$/, '')
    if (!names.has(key)) names.set(key, names.size + 1)
    return `friend ${names.get(key)}`
  }
  let left = 0
  const story: string[] = []
  for (const line of sofa.split(/\r?\n/)) {
    if (!line.trim()) continue
    const m = /^(\d{4}-\d\d-\d\dT[\d:]{8})\.\d+Z (app|bridge|syncplay|problem)\s+(.*)$/.exec(line)
    const [, time, from, text = ''] = m ?? []
    let told: string | null = null
    if (from === 'bridge') {
      try {
        told = tellEvent(JSON.parse(text) as Record<string, unknown>, who)
      } catch {
        // not one of our events
      }
    } else if (from === 'app') told = tellApp(text)
    else if (from === 'problem') told = tellProblem(text)
    else told = tellPlace(m ? text : line)
    if (told === null) left++
    else story.push(time ? `${time.replace('T', ' ')} ${told}` : told)
  }
  return [
    'A report from Sofa. It contains no names, no room, no chat and no titles.',
    '',
    `Sofa ${facts.version} on ${facts.system}, ${facts.threads} threads, ${facts.memory} GB`,
    `Screens: ${facts.screens.join(', ')}`,
    `Speaks ${facts.language}, helps a slow computer: ${facts.light ? 'yes' : 'no'}`,
    '',
    'The last film:',
    ...tellFilm(mpv),
    '',
    'What happened (UTC):',
    ...story.slice(-LINES),
    '',
    `Left out because it could be private: ${left} lines`,
    '',
  ].join('\n')
}
