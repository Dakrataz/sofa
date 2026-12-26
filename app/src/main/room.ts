/**
 * What happens in the room. Pure functions: a state and something that happened go in, the new state and a list of
 * things to do come out. Nothing in here starts a program, opens a file or waits. Syncing is Syncplay's job.
 */
import { clock, episodeText, lengthDifference, readFilmName } from '../shared/film.ts'
import { texts } from '../shared/texts.ts'
import {
  LOOK_COUNT,
  NAME_MAX,
  type AppState,
  type MainButton,
  type Person,
  type Phase,
  type ProblemCode,
  type Profile,
  type Tone,
  type Video,
} from '../shared/types.ts'
import type { BridgeCommand, BridgeEvent, BridgeUser } from './protocol.ts'

/** My video. The window only ever gets `video`. */
export interface MyVideo {
  video: Video
  /** to compare it with the others */
  fileName: string
  path: string
}

/** What a friend's app tells about them. The server may rename "Alex" to "Alex_", so the name comes along. */
interface Friend {
  name: string
  look: number
  watching: boolean
}

export interface RoomState {
  phase: Phase
  profile: Profile
  mine: MyVideo | null
  users: BridgeUser[]
  friends: Record<string, Friend>
  online: boolean
  playerReady: boolean
  /** I pressed "I am ready". The bridge forgets it when the connection drops, this does not. */
  wantsReady: boolean
  paused: boolean
  position: number
  count: number
  /** I pressed start, so my app sends "play" at zero */
  starter: boolean
  note: string | null
  problem: ProblemCode | null
  /** film windows that ended before they were ready, one after the other */
  failedStarts: number
  /** the bridge ended because the film is gone, and waits for another one */
  noBridge: boolean
  /** The film has ended, but the pause has not arrived here yet. 'lead': after that my app takes the room to 0:00. */
  ending: 'no' | 'lead' | 'follow'
}

export type Input =
  | { type: 'seat'; profile: Profile; mine: MyVideo }
  | { type: 'bridge'; event: BridgeEvent }
  | { type: 'bridgeEnded' }
  | { type: 'press'; button: MainButton }
  | { type: 'startWithout' }
  | { type: 'video'; mine: MyVideo }
  /** somebody picked a file that is not a film */
  | { type: 'badVideo' }
  | { type: 'leave' }
  | { type: 'retry' }
  | { type: 'dismiss' }
  | { type: 'problem'; code: ProblemCode }
  | { type: 'countdown' }
  | { type: 'seatTimeout' }
  | { type: 'noteTimeout' }

export type Timer = 'countdown' | 'seatTimeout' | 'noteTimeout'

export type Effect =
  | { do: 'startBridge' }
  | { do: 'stopBridge' }
  | { do: 'send'; command: BridgeCommand }
  | { do: 'load'; fromStart: boolean }
  | { do: 'showFilm' }
  | { do: 'focusApp' }
  /** find out whether it is the internet or the server, then report a problem */
  | { do: 'diagnose' }
  | { do: 'timer'; timer: Timer; ms: number }
  | { do: 'cancel'; timer: Timer }

export type Step = [RoomState, Effect[]]

export const COUNT_STEP = 800
const SEAT_TIMEOUT = 25_000
const NOTE_TIME = 7_000
const MAX_FAILED_STARTS = 3

export const emptyRoom = (profile: Profile): RoomState => ({
  phase: 'start',
  profile,
  mine: null,
  users: [],
  friends: {},
  online: false,
  playerReady: false,
  wantsReady: false,
  paused: true,
  position: 0,
  count: 0,
  starter: false,
  note: null,
  problem: null,
  failedStarts: 0,
  noBridge: false,
  ending: 'no',
})

const send = (command: BridgeCommand): Effect => ({ do: 'send', command })

/** Who I am, for the other apps. */
const introduce = (s: RoomState): Effect =>
  send({ cmd: 'signal', kind: 'look', data: [s.profile.name, s.profile.look, s.phase === 'film' ? 1 : 0] })

const seated = (s: RoomState): boolean => s.phase === 'waiting' || s.phase === 'counting' || s.phase === 'film'

function say(s: RoomState, note: string): Step {
  return [{ ...s, note }, [{ do: 'timer', timer: 'noteTimeout', ms: NOTE_TIME }]]
}

export function step(s: RoomState, input: Input): Step {
  switch (input.type) {
    case 'seat':
      return [
        { ...emptyRoom(input.profile), mine: input.mine, phase: 'seating' },
        [{ do: 'startBridge' }, { do: 'timer', timer: 'seatTimeout', ms: SEAT_TIMEOUT }],
      ]

    case 'bridge':
      return onBridge(s, input.event)

    case 'bridgeEnded':
      return onBridgeEnded(s)

    case 'press':
      return onPress(s, input.button)

    case 'startWithout':
      return canStart(s) ? [s, [send({ cmd: 'signal', kind: 'count' })]] : [s, []]

    case 'video':
      return onNewVideo(s, input.mine)

    case 'badVideo':
      return s.phase === 'waiting' ? say(s, texts.start.hint.unreadable) : [s, []]

    case 'leave':
      return [
        { ...emptyRoom(s.profile), mine: s.mine },
        [{ do: 'stopBridge' }, { do: 'cancel', timer: 'countdown' }, { do: 'cancel', timer: 'seatTimeout' }],
      ]

    case 'retry': {
      if (!s.problem) return [s, []]
      const next = { ...s, problem: null }
      const pointless = s.problem === 'file_unreadable' || !s.mine || !s.profile.name || s.phase !== 'start'
      return pointless ? [next, []] : step(next, { type: 'seat', profile: s.profile, mine: s.mine as MyVideo })
    }

    case 'dismiss':
      return [{ ...s, problem: null }, []]

    case 'problem':
      return onProblem(s, input.code)

    case 'countdown':
      if (s.phase !== 'counting') return [s, []]
      if (s.count > 1) {
        return [{ ...s, count: s.count - 1 }, [{ do: 'timer', timer: 'countdown', ms: COUNT_STEP }]]
      }
      return openFilm(s)

    case 'seatTimeout':
      return s.phase === 'seating' ? [s, [{ do: 'diagnose' }]] : [s, []]

    case 'noteTimeout':
      // By now everybody has stopped. If not, somebody wants to go on watching.
      return s.online || !seated(s) ? [{ ...s, note: null, ending: 'no' }, []] : [s, []]
  }
}

function onBridge(s: RoomState, e: BridgeEvent): Step {
  switch (e.event) {
    case 'connection': {
      if (!e.online) {
        if (!seated(s)) return [s, []]
        const phase = s.phase === 'counting' ? 'waiting' : s.phase
        return [
          { ...s, online: false, phase, count: 0, note: texts.note.offline },
          [{ do: 'cancel', timer: 'countdown' }, { do: 'cancel', timer: 'noteTimeout' }],
        ]
      }
      const phase = s.phase === 'seating' ? 'waiting' : s.phase
      const note = s.note === texts.note.offline ? null : s.note
      const next = { ...s, online: true, phase, note }
      const effects: Effect[] = [{ do: 'cancel', timer: 'seatTimeout' }, introduce(next)]
      if (s.wantsReady) effects.push(send({ cmd: 'ready', value: true }))
      return [next, effects]
    }

    case 'player_ready':
      return [{ ...s, playerReady: true, failedStarts: 0, note: s.note === texts.note.reloading ? null : s.note }, []]

    case 'users': {
      const before = new Set(s.users.map((u) => u.name))
      const next = { ...s, users: e.users }
      const newcomers = e.users.some((u) => !u.me && !before.has(u.name))
      return [next, newcomers && s.online ? [introduce(next)] : []]
    }

    case 'playback': {
      const next = { ...s, paused: e.paused, position: e.position }
      if (s.ending !== 'no') {
        if (!e.paused) return [next, []]
        return [{ ...next, ending: 'no' }, s.ending === 'lead' ? [send({ cmd: 'seek', position: 0 })] : []]
      }
      // The others are faster, or somebody started the hidden film without a countdown: go along with it
      const goAlong = !e.paused && s.playerReady && (s.phase === 'counting' || (s.phase === 'waiting' && s.wantsReady))
      return goAlong ? openFilm({ ...next, starter: false }) : [next, []]
    }

    case 'ended': {
      if (s.phase !== 'film') return [s, []]
      // The room goes back to the beginning, or the next episode would open at the end. But pause first: Syncplay
      // sends "playing" or "paused" along with a jump, and the film would go on from there, out of sight.
      const [next, effects] = backToTheSofa({ ...s, ending: s.paused ? 'no' : 'lead' }, texts.note.ended)
      const rewind: Effect[] = s.paused ? [send({ cmd: 'seek', position: 0 })] : [send({ cmd: 'pause' })]
      return [{ ...next, position: 0 }, [send({ cmd: 'signal', kind: 'ended' }), ...rewind, ...effects]]
    }

    case 'signal':
      return onSignal(s, e.from, e.me, e.kind, e.data)

    case 'user_gone': {
      const name = s.friends[e.name]?.name ?? plainName(e.name)
      // Only here: a new friend's introduction can arrive a second before they are on the list of users
      const friends = Object.fromEntries(Object.entries(s.friends).filter(([id]) => id !== e.name))
      const next = { ...s, friends }
      return seated(s) ? say(next, e.reason === 'left' ? texts.note.left(name) : texts.note.lost(name)) : [next, []]
    }

    case 'error':
      return e.code === 'server_unreachable' ? [s, [{ do: 'stopBridge' }, { do: 'diagnose' }]] : onProblem(s, e.code)

    case 'started':
    case 'chat':
    case 'log':
      return [s, []]
  }
  return [s, []] // a newer bridge may know more events
}

function onSignal(s: RoomState, from: string, me: boolean, kind: string, data: unknown): Step {
  if (kind === 'look' && !me && Array.isArray(data)) {
    const [name, look, watching] = data as unknown[]
    if (typeof name !== 'string' || !name.trim() || typeof look !== 'number') return [s, []]
    const friend: Friend = {
      name: name.trim().slice(0, NAME_MAX),
      look: look >= 0 && look < LOOK_COUNT ? Math.floor(look) : 0,
      watching: watching === 1,
    }
    return [{ ...s, friends: { ...s.friends, [from]: friend } }, []]
  }
  if (kind === 'count' && s.phase === 'waiting' && s.wantsReady && s.playerReady) {
    return [
      { ...s, phase: 'counting', count: 3, starter: me, note: null },
      [{ do: 'timer', timer: 'countdown', ms: COUNT_STEP }],
    ]
  }
  if (kind === 'ended' && !me && s.phase === 'film') {
    return backToTheSofa({ ...s, position: 0, ending: s.paused ? 'no' : 'follow' }, texts.note.ended)
  }
  return [s, []]
}

function onPress(s: RoomState, button: MainButton): Step {
  if (!seated(s)) return [s, []]
  switch (button) {
    case 'ready':
      return [{ ...s, wantsReady: true }, [send({ cmd: 'ready', value: true })]]
    case 'undo':
      return s.phase === 'waiting' ? [{ ...s, wantsReady: false }, [send({ cmd: 'ready', value: false })]] : [s, []]
    case 'start':
      return canStart(s) && missing(s).length === 0 ? [s, [send({ cmd: 'signal', kind: 'count' })]] : [s, []]
    case 'join': {
      if (s.phase !== 'waiting' || !s.playerReady || !filmIsOn(s)) return [s, []]
      const [next, effects] = openFilm({ ...s, starter: false, wantsReady: true })
      return [next, [send({ cmd: 'ready', value: true }), ...effects]]
    }
    case 'show':
      return s.phase === 'film' ? [s, [{ do: 'showFilm' }]] : [s, []]
  }
}

function openFilm(s: RoomState): Step {
  const next: RoomState = { ...s, phase: 'film', count: 0, note: null }
  const effects: Effect[] = [{ do: 'cancel', timer: 'countdown' }, { do: 'showFilm' }]
  if (s.starter) effects.push(send({ cmd: 'play' }))
  return [next, [...effects, introduce(next)]]
}

function backToTheSofa(s: RoomState, note: string): Step {
  const [next, effects] = say({ ...s, phase: 'waiting', wantsReady: false, starter: false }, note)
  return [
    next,
    [
      send({ cmd: 'window', visible: false }),
      send({ cmd: 'ready', value: false }),
      introduce(next),
      { do: 'focusApp' },
      ...effects,
    ],
  ]
}

/** The film window was closed, or the bridge crashed. Both end the bridge. */
function onBridgeEnded(s: RoomState): Step {
  if (s.phase === 'start') return [s, []]
  if (s.phase === 'seating') return onProblem(s, 'player_failed')
  if (s.problem === 'file_unreadable') return [{ ...s, noBridge: true, online: false, playerReady: false }, []]
  const failedStarts = s.playerReady ? 0 : s.failedStarts + 1
  if (failedStarts >= MAX_FAILED_STARTS) return onProblem({ ...s, failedStarts }, 'player_failed')
  const watched = s.phase === 'film'
  const next: RoomState = {
    ...s,
    phase: 'waiting',
    online: false,
    playerReady: false,
    wantsReady: watched ? false : s.wantsReady,
    paused: true,
    count: 0,
    starter: false,
    failedStarts,
    ending: 'no',
  }
  const effects: Effect[] = [{ do: 'cancel', timer: 'countdown' }, { do: 'startBridge' }]
  if (!watched) return [next, effects]
  const [told, more] = say(next, texts.note.closed)
  return [told, [...effects, { do: 'focusApp' }, ...more]]
}

function onNewVideo(s: RoomState, mine: MyVideo): Step {
  if (s.phase === 'start') return [{ ...s, mine }, []]
  if (s.phase !== 'waiting') return [s, []]
  const before = s.mine && readFilmName(s.mine.fileName)
  const now = readFilmName(mine.fileName)
  const otherFilm = !before || before.title !== now.title || before.season !== now.season || before.episode !== now.episode
  // Never pull friends who are watching back to the beginning
  const fromStart = otherFilm && !filmIsOn(s)
  const next: RoomState = {
    ...s,
    mine,
    wantsReady: false,
    playerReady: false,
    position: fromStart ? 0 : s.position,
    problem: null,
    note: texts.note.reloading,
    noBridge: false,
  }
  if (s.noBridge) return [next, [{ do: 'startBridge' }]]
  return [next, [{ do: 'cancel', timer: 'noteTimeout' }, send({ cmd: 'ready', value: false }), { do: 'load', fromStart }]]
}

function onProblem(s: RoomState, code: ProblemCode): Step {
  // A film that does not open is no reason to leave the room: pick another one
  if (code === 'file_unreadable' && s.phase === 'waiting') {
    return [{ ...s, problem: code, wantsReady: false, note: null }, [send({ cmd: 'ready', value: false })]]
  }
  if (s.phase === 'start') return [{ ...s, problem: code }, []]
  return [
    { ...emptyRoom(s.profile), mine: s.mine, problem: code },
    [{ do: 'stopBridge' }, { do: 'cancel', timer: 'countdown' }, { do: 'cancel', timer: 'seatTimeout' }],
  ]
}

// --- what the window shows ------------------------------------------------

const plainName = (serverName: string): string => serverName.replace(/_+$/, '') || serverName

const isReady = (s: RoomState, u: BridgeUser): boolean =>
  u.me ? s.wantsReady && s.playerReady : u.ready && u.file !== null

const missing = (s: RoomState): BridgeUser[] => s.users.filter((u) => !isReady(s, u))

const canStart = (s: RoomState): boolean =>
  s.phase === 'waiting' && s.online && s.wantsReady && s.playerReady && !filmIsOn(s)

/** Somebody is watching already, even if the film is paused right now. */
const filmIsOn = (s: RoomState): boolean =>
  (!s.paused && s.ending === 'no') || s.users.some((u) => !u.me && s.friends[u.name]?.watching === true)

function statusOf(s: RoomState, u: BridgeUser): [string, Tone] {
  const t = texts.status
  if (u.me) {
    if (s.phase === 'film') return [t.watching, 'good']
    if (!s.playerReady) return [t.looking, 'busy']
  } else {
    if (!u.file) return [t.looking, 'busy']
    if (u.sameFile === false) return [howDifferent(s, u.file), 'busy']
    if (s.friends[u.name]?.watching) return [t.watching, 'good']
  }
  return isReady(s, u) ? [t.ready, 'good'] : [t.notReady, 'busy']
}

function howDifferent(s: RoomState, theirs: { name: string; duration: number }): string {
  const my = s.mine && readFilmName(s.mine.fileName)
  const their = readFilmName(theirs.name)
  if (my && their.episode !== null && (their.episode !== my.episode || their.season !== my.season)) {
    return texts.status.hasEpisode(their.episode)
  }
  const myFile = s.users.find((u) => u.me)?.file
  return (myFile && lengthDifference(myFile.duration, theirs.duration)) ?? texts.status.different
}

function peopleOf(s: RoomState): Person[] {
  const people = s.users.map((u): Person => {
    const [status, tone] = statusOf(s, u)
    const friend = s.friends[u.name]
    return {
      id: u.name,
      me: u.me,
      name: u.me ? s.profile.name : (friend?.name ?? plainName(u.name)),
      look: u.me ? s.profile.look : (friend?.look ?? 1),
      status,
      tone,
    }
  })
  if (!people.some((p) => p.me)) {
    people.push({ id: '', me: true, name: s.profile.name, look: s.profile.look, status: texts.status.looking, tone: 'busy' })
  }
  // I sit on the left, and nobody changes seats when somebody else arrives
  return people.sort((a, b) => Number(b.me) - Number(a.me) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
}

function buttonOf(s: RoomState): AppState['button'] {
  const make = (action: MainButton, enabled = true): AppState['button'] => ({ action, label: texts.button[action], enabled })
  if (s.phase === 'film') return make('show')
  if (filmIsOn(s)) return make('join', s.online && s.playerReady)
  if (!s.wantsReady) return make('ready', s.online)
  if (missing(s).length > 0 || !s.online) return make('undo', s.phase === 'waiting')
  return make('start', canStart(s))
}

function subtitleOf(s: RoomState): string {
  if (!s.mine) return ''
  if (s.phase === 'film') return texts.room.filmOpen
  if (filmIsOn(s)) return texts.room.running
  const episode = episodeText(readFilmName(s.mine.fileName))
  const place = s.position >= 5 && s.ending === 'no' ? texts.room.carriesOn(clock(s.position)) : null
  const line = [episode, place].filter(Boolean).join(', ') || s.mine.video.details
  return line.charAt(0).toUpperCase() + line.slice(1)
}

export function view(s: RoomState): AppState {
  const others = missing(s).filter((u) => !u.me)
  const names = others.map((u) => s.friends[u.name]?.name ?? plainName(u.name))
  return {
    phase: s.phase,
    room: s.profile.room,
    video: s.mine?.video ?? null,
    subtitle: subtitleOf(s),
    people: seated(s) ? peopleOf(s) : [],
    button: buttonOf(s),
    startWithout: canStart(s) && names.length > 0 ? texts.room.startWithout(names) : null,
    count: s.count,
    note: s.note,
    problem: s.problem,
  }
}
