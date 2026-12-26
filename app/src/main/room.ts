/**
 * What happens in the room. Pure functions: a state and something that happened go in, the new state and a list of
 * things to do come out. Nothing in here starts a program, opens a file or waits. Syncing is Syncplay's job.
 */
import { clock, episodeText, lengthDifference, readFilmName } from '../shared/film.ts'
import { texts } from '../shared/texts.ts'
import {
  LOOK_COUNT,
  NAME_MAX,
  REACTION_COUNT,
  REASONS,
  type AppState,
  type ChatLine,
  type FilmState,
  type Languages,
  type MainButton,
  type Person,
  type Phase,
  type ProblemCode,
  type Profile,
  type Reason,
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
  /** in seconds, 0 if unknown */
  duration: number
  /** where we stopped last time */
  place: number | null
}

/** What a friend's app tells about them. The server may rename "Alex" to "Alex_", so the name comes along. */
interface Friend {
  name: string
  look: number
  watching: boolean
  /** Stays the same when the connection drops and the server knows them under a new name */
  session: string
  /** who came later has a higher number */
  n: number
}

/** Somebody who is not there any more. "back": they are, but the film is still stopped because of them. */
interface Gone {
  id: string
  name: string
  look: number
  session: string
  how: 'lost' | 'left' | 'back'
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

  /** my own, see Friend */
  session: string
  /** names the server had for me before my connection dropped. It takes a while to notice that they are nobody. */
  oldNames: string[]
  /** the server has told us where the room is */
  roomKnown: boolean
  /** this film was already taken to where we stopped last time, or did not need it */
  carriedOn: boolean

  // --- on top of the film ---
  /** why the film is stopped. Null while nobody stopped it, such as right before the start. */
  stop: { by: string | null; me: boolean; reason: Reason | null; welcome: boolean } | null
  /** A reason is faster than the pause it belongs to. */
  early: { by: string; reason: Reason } | null
  gone: Gone[]
  /** the card about them is open */
  asking: boolean
  /** I pressed "Wait for Theo" */
  waiting: boolean
  chat: ChatLine[]
  /** they start together with me */
  expected: string[]
  pop: FilmState['pop']
  /** numbers for chat lines, reactions and friends */
  n: number
  languages: Languages
}

export type Input =
  | { type: 'seat'; profile: Profile; mine: MyVideo }
  | { type: 'bridge'; event: BridgeEvent }
  | { type: 'bridgeEnded' }
  | { type: 'press'; button: MainButton }
  | { type: 'startWithout' }
  | { type: 'startOver' }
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
  /** for the next time: where we stopped in this film, and the chosen languages */
  | { do: 'rememberPlace' }
  | { do: 'rememberLanguages' }
  /** find out whether it is the internet or the server, then report a problem */
  | { do: 'diagnose' }
  | { do: 'timer'; timer: Timer; ms: number }
  | { do: 'cancel'; timer: Timer }

export type Step = [RoomState, Effect[]]

export const COUNT_STEP = 800
const SEAT_TIMEOUT = 25_000
const NOTE_TIME = 7_000
const MAX_FAILED_STARTS = 3
const CHAT_LINES = 4
const CHAT_MAX = 150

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
  session: '',
  oldNames: [],
  roomKnown: false,
  carriedOn: false,
  stop: null,
  early: null,
  gone: [],
  asking: false,
  waiting: false,
  chat: [],
  expected: [],
  pop: null,
  n: 0,
  languages: { audio: null, sub: null },
})

/** Out of the room, but still the same person with the same film. */
const outside = (s: RoomState, profile = s.profile): RoomState => ({
  ...emptyRoom(profile),
  mine: s.mine,
  session: s.session,
  languages: s.languages,
})

const send = (command: BridgeCommand): Effect => ({ do: 'send', command })

/** Who I am, for the other apps. */
const introduce = (s: RoomState): Effect =>
  send({ cmd: 'signal', kind: 'look', data: [s.profile.name, s.profile.look, s.phase === 'film' ? 1 : 0, s.session] })

export const seated = (s: RoomState): boolean => s.phase === 'waiting' || s.phase === 'counting' || s.phase === 'film'

function say(s: RoomState, note: string): Step {
  return [{ ...s, note }, [{ do: 'timer', timer: 'noteTimeout', ms: NOTE_TIME }]]
}

export function step(s: RoomState, input: Input): Step {
  switch (input.type) {
    case 'seat':
      return [
        { ...outside(s, input.profile), mine: input.mine, phase: 'seating' },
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

    case 'startOver':
      return canStartOver(s) ? [{ ...s, position: 0 }, [send({ cmd: 'seek', position: 0 })]] : [s, []]

    case 'video':
      return onNewVideo(s, input.mine)

    case 'badVideo':
      return s.phase === 'waiting' ? say(s, texts.start.hint.unreadable) : [s, []]

    case 'leave':
      return [
        outside(s),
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
          { ...s, online: false, phase, count: 0, note: texts.note.offline, stop: null, early: null, gone: [], asking: false, waiting: false },
          [{ do: 'cancel', timer: 'countdown' }, { do: 'cancel', timer: 'noteTimeout' }],
        ]
      }
      const phase = s.phase === 'seating' ? 'waiting' : s.phase
      const note = s.note === texts.note.offline ? null : s.note
      const next = { ...s, online: true, phase, note, stop: s.phase === 'film' ? { by: null, me: false, reason: null, welcome: true } : null }
      const effects: Effect[] = [{ do: 'cancel', timer: 'seatTimeout' }, introduce(next)]
      if (s.wantsReady) effects.push(send({ cmd: 'ready', value: true }))
      return [next, effects]
    }

    case 'player_ready':
      return carryOn({ ...s, playerReady: true, failedStarts: 0, note: s.note === texts.note.reloading ? null : s.note })

    case 'users': {
      const before = new Set(s.users.map((u) => u.name))
      const myOldName = s.users.find((u) => u.me)?.name
      const myName = e.users.find((u) => u.me)?.name
      const renamed = myOldName !== undefined && myName !== undefined && myOldName !== myName
      const [next, effects] = carryOn({ ...s, users: e.users, oldNames: renamed ? [...s.oldNames, myOldName] : s.oldNames })
      const newcomers = e.users.some((u) => !u.me && !before.has(u.name))
      return [next, newcomers && s.online ? [introduce(next), ...effects] : effects]
    }

    case 'playback': {
      const [next, saved] = remember({ ...s, paused: e.paused, position: e.position })
      if (s.ending !== 'no') {
        if (!e.paused) return [next, []]
        return [{ ...next, ending: 'no' }, s.ending === 'lead' ? [send({ cmd: 'seek', position: 0 })] : []]
      }
      // The others are faster, or somebody started the hidden film without a countdown: go along with it
      const goAlong = !e.paused && s.playerReady && (s.phase === 'counting' || (s.phase === 'waiting' && s.wantsReady))
      return goAlong ? openFilm({ ...next, starter: false }) : [next, saved]
    }

    // The word of the server: only this opens and closes the cards. The film itself is a moment behind.
    case 'pause': {
      const known = { ...s, roomKnown: true, position: s.phase === 'film' ? s.position : e.position }
      if (!e.paused) return [goesOn(known), []]
      if (s.phase !== 'film') return carryOn({ ...known, paused: true })
      // At the end the film stops by itself. That is not a break.
      if (s.mine?.duration && e.position > s.mine.duration - 2) return [known, []]
      if (e.by === null || s.stop?.welcome) return [known, []]
      const reason = s.early?.by === e.by ? s.early.reason : null
      return [{ ...known, early: null, stop: { by: e.by, me: e.me, reason, welcome: false } }, []]
    }

    case 'jump': {
      if (s.phase !== 'film' || e.by === null) return [s, []]
      const line = texts.film.jumped(clock(e.position))
      const last = s.chat[s.chat.length - 1]
      // Ten times "+10" is one jump
      const chat = last && last.who === nameOf(s, e.by, e.me) && last.text.startsWith(texts.film.jumped('')) ? s.chat.slice(0, -1) : s.chat
      return [write({ ...s, chat }, e.by, e.me, line), []]
    }

    case 'chat':
      return e.text.trim() ? [write(s, e.from, e.me, e.text.trim()), []] : [s, []]

    case 'film':
      return onFilm(s, e.action, e.data)

    case 'ended': {
      if (s.phase !== 'film') return [s, []]
      // The room goes back to the beginning, or the next episode would open at the end. But pause first: Syncplay
      // sends "playing" or "paused" along with a jump, and the film would go on from there, out of sight.
      const [next, effects] = backToTheSofa({ ...s, ending: s.paused ? 'no' : 'lead' }, texts.note.ended)
      const rewind: Effect[] = s.paused ? [send({ cmd: 'seek', position: 0 })] : [send({ cmd: 'pause' })]
      return [forgetPlace({ ...next, position: 0 }), [send({ cmd: 'signal', kind: 'ended' }), ...rewind, ...effects, { do: 'rememberPlace' }]]
    }

    case 'signal':
      return onSignal(s, e.from, e.me, e.kind, e.data)

    case 'user_gone': {
      const friend = s.friends[e.name]
      const name = friend?.name ?? plainName(e.name)
      // Only here: a new friend's introduction can arrive a second before they are on the list of users
      const friends = Object.fromEntries(Object.entries(s.friends).filter(([id]) => id !== e.name))
      const next = { ...s, friends, oldNames: s.oldNames.filter((old) => old !== e.name) }
      // Somebody who was away for a moment has two names on the server for a while. Now the old one ends, and that
      // stops the film once more.
      if (s.oldNames.includes(e.name)) {
        return [s.phase === 'film' ? { ...next, stop: { by: null, me: false, reason: null, welcome: true } } : next, []]
      }
      const returned = friend !== undefined && friend.session !== '' && Object.values(friends).some((f) => f.session === friend.session)
      if (s.phase === 'film') {
        const how = returned ? 'back' : e.reason
        const gone: Gone = { id: e.name, name, look: friend?.look ?? 1, session: friend?.session ?? '', how }
        const told: RoomState = { ...next, gone: [...s.gone.filter((g) => g.id !== e.name && !same(g, gone)), gone], asking: true, waiting: false, stop: null }
        return returned ? [told, []] : say(told, e.reason === 'left' ? texts.note.left(name) : texts.note.lost(name))
      }
      if (returned) return [next, []]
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
    const [name, look, watching, session] = data as unknown[]
    if (typeof name !== 'string' || !name.trim() || typeof look !== 'number') return [s, []]
    const known = s.friends[from]
    const friend: Friend = {
      name: name.trim().slice(0, NAME_MAX),
      look: look >= 0 && look < LOOK_COUNT ? Math.floor(look) : 0,
      watching: watching === 1,
      session: typeof session === 'string' ? session.slice(0, 12) : '',
      n: known?.n ?? s.n,
    }
    const next: RoomState = { ...s, n: s.n + 1, friends: { ...s.friends, [from]: friend } }
    if (s.phase !== 'film') return [next, []]
    const was = s.gone.find((g) => same(g, friend))
    if (was) {
      const gone: Gone[] = s.gone.flatMap((g) => (g !== was ? [g] : s.asking ? [{ ...g, id: from, how: 'back' as const }] : []))
      return [write({ ...next, gone }, from, false, texts.film.isBack), []]
    }
    if (!friend.watching || known?.watching) return [next, []]
    // Who starts together with me is no news
    if (s.expected.includes(from)) return [{ ...next, expected: s.expected.filter((id) => id !== from) }, []]
    return [write(next, from, false, texts.film.isHere), []]
  }
  if (kind === 'react' && s.phase === 'film' && typeof data === 'number' && Number.isInteger(data) && data >= 1 && data <= REACTION_COUNT) {
    return [{ ...s, n: s.n + 1, pop: { n: s.n + 1, kind: data, who: nameOf(s, from, me) } }, []]
  }
  if (kind === 'reason' && s.phase === 'film') {
    const reason = data === 'sofa' ? data : REASONS.find((known) => known === data)
    if (!reason) return [s, []]
    const told = write(s, from, me, texts.film.does[reason])
    if (s.stop?.by === from) return [{ ...told, stop: { ...s.stop, reason } }, []]
    return s.paused ? [s, []] : [{ ...told, early: { by: from, reason } }, []]
  }
  if (kind === 'count' && s.phase === 'waiting' && s.wantsReady && s.playerReady) {
    return [
      { ...s, phase: 'counting', count: 3, starter: me, note: null },
      [{ do: 'timer', timer: 'countdown', ms: COUNT_STEP }],
    ]
  }
  if (kind === 'ended' && !me && s.phase === 'film') {
    const [next, effects] = backToTheSofa({ ...s, position: 0, ending: s.paused ? 'no' : 'follow' }, texts.note.ended)
    return [forgetPlace(next), [...effects, { do: 'rememberPlace' }]]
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
      const [open, effects] = openFilm({ ...s, starter: false, wantsReady: true })
      const next: RoomState = { ...open, stop: s.paused ? { by: null, me: false, reason: null, welcome: false } : null }
      return [next, [send({ cmd: 'ready', value: true }), ...effects]]
    }
    case 'show':
      return s.phase === 'film' ? [s, [{ do: 'showFilm' }]] : [s, []]
  }
}

function openFilm(s: RoomState): Step {
  const next: RoomState = { ...s, phase: 'film', count: 0, note: null, ...nobodyStopped, gone: [], pop: null, expected: s.users.filter((u) => !u.me && u.ready).map((u) => u.name) }
  const effects: Effect[] = [{ do: 'cancel', timer: 'countdown' }, { do: 'showFilm' }]
  if (s.starter) effects.push(send({ cmd: 'play' }))
  return [next, [...effects, introduce(next)]]
}

const nobodyStopped = { stop: null, early: null, asking: false, waiting: false } as const

/** The film runs: every card about a stop is over. Who is still away stays away. */
const goesOn = (s: RoomState): RoomState =>
  s.stop || s.early || s.asking ? { ...s, ...nobodyStopped, gone: s.gone.filter((g) => g.how === 'lost') } : s

/** Somebody pressed something on top of the film. */
function onFilm(s: RoomState, action: string, data: unknown): Step {
  if (action === 'language') {
    const languages = chooseLanguage(s.languages, data)
    return languages ? [{ ...s, languages }, [{ do: 'rememberLanguages' }]] : [s, []]
  }
  if (s.phase !== 'film') return [s, []]
  if (action === 'back') {
    // Everybody has stopped already, or stops now
    const pause: Effect[] = s.paused ? [] : [send({ cmd: 'signal', kind: 'reason', data: 'sofa' }), send({ cmd: 'pause' })]
    const [next, effects] = backToTheSofa(s, texts.note.closed)
    return [next, [...pause, ...effects]]
  }
  if (!s.online) return [s, []]
  if (action === 'react' && typeof data === 'number') return [s, [send({ cmd: 'signal', kind: 'react', data })]]
  if (action === 'chat' && typeof data === 'string' && data.trim()) {
    return [s, [send({ cmd: 'chat', text: [...data.trim()].slice(0, CHAT_MAX).join('') })]]
  }
  if (action === 'card') {
    if (data === 'carry_on' || data === 'without') return s.paused ? [s, [send({ cmd: 'play' })]] : [s, []]
    if (data === 'wait') return [{ ...s, waiting: true }, []]
    if (s.stop?.me && REASONS.some((reason) => reason === data)) return [s, [send({ cmd: 'signal', kind: 'reason', data })]]
  }
  return [s, []]
}

function chooseLanguage(before: Languages, data: unknown): Languages | null {
  if (typeof data !== 'object' || data === null) return null
  const { kind, lang, title, off } = data as Record<string, unknown>
  if (kind === 'sub' && off === true) return { ...before, sub: { off: true } }
  if ((kind !== 'sub' && kind !== 'audio') || typeof lang !== 'string') return null
  return { ...before, [kind]: { lang, title: typeof title === 'string' ? title : null } }
}

/** One more line in the chat. */
function write(s: RoomState, id: string, me: boolean, text: string): RoomState {
  const line: ChatLine = { n: s.n + 1, who: nameOf(s, id, me), ink: INKS[me ? s.profile.look : (s.friends[id]?.look ?? 1)] ?? INKS[1], text }
  return { ...s, n: s.n + 1, chat: [...s.chat, line].slice(-CHAT_LINES) }
}

/** The colours of the names in the chat, close to the hair of each character. Readable on the dark bubble. */
const INKS = ['FFA3C0', 'FFB48C', 'FFD23F', '9DB8FF', 'FF9C9C'] as const

const nameOf = (s: RoomState, id: string, me: boolean): string => (me ? s.profile.name : (s.friends[id]?.name ?? plainName(id)))

/** The same person, maybe with a new name on the server. */
const same = (a: { session: string; name: string; look: number }, b: { session: string; name: string; look: number }): boolean =>
  a.session || b.session ? a.session === b.session : a.name === b.name && a.look === b.look

// --- carry on where we stopped ----------------------------------------------

/** At the beginning there is nothing to remember, and during the credits the film is over. */
function placeAt(position: number, duration: number): number | null {
  const credits = Math.min(600, duration * 0.08)
  return position < 30 || (duration > 0 && position > duration - credits) ? null : Math.floor(position)
}

const forgetPlace = (s: RoomState): RoomState => (s.mine ? { ...s, mine: { ...s.mine, place: null } } : s)

function remember(s: RoomState): Step {
  if (s.phase !== 'film' || !s.mine || s.ending !== 'no') return [s, []]
  const place = placeAt(s.position, s.mine.duration)
  const old = s.mine.place
  const enough = place === null || old === null ? place !== old : Math.abs(place - old) >= (s.paused ? 1 : 5)
  return enough ? [{ ...s, mine: { ...s.mine, place } }, [{ do: 'rememberPlace' }]] : [s, []]
}

const sameFilm = (a: string, b: string): boolean => {
  const [x, y] = [readFilmName(a), readFilmName(b)]
  return a === b || (x.title === y.title && x.season === y.season && x.episode === y.episode)
}

const othersHave = (s: RoomState, fileName: string): boolean =>
  present(s).some((u) => !u.me && u.file !== null && sameFilm(u.file.name, fileName))

/** The first one with this film in an empty room takes the room to where we stopped. All others follow the room. */
function carryOn(s: RoomState): Step {
  if (s.carriedOn || s.phase !== 'waiting' || !s.playerReady || !s.online || !s.roomKnown || !s.mine || !s.users.length) return [s, []]
  const next = { ...s, carriedOn: true }
  const { place } = s.mine
  if (place === null || s.position >= 5 || filmIsOn(s) || othersHave(s, s.mine.fileName)) return [next, []]
  return [{ ...next, position: place }, [send({ cmd: 'seek', position: place })]]
}

const canStartOver = (s: RoomState): boolean =>
  s.phase === 'waiting' && s.online && s.playerReady && s.position >= 5 && s.ending === 'no' && !filmIsOn(s)

function backToTheSofa(s: RoomState, note: string): Step {
  const [next, effects] = say({ ...s, phase: 'waiting', wantsReady: false, starter: false, ...nobodyStopped, gone: [] }, note)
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
    roomKnown: false,
    carriedOn: false,
    ...nobodyStopped,
    gone: [],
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
  // Never pull friends back to the beginning: not when they watch, and not when they have this film open already
  const fromStart = otherFilm && !filmIsOn(s) && !othersHave(s, mine.fileName)
  const next: RoomState = {
    ...s,
    mine,
    wantsReady: false,
    playerReady: false,
    position: fromStart ? 0 : s.position,
    problem: null,
    note: texts.note.reloading,
    noBridge: false,
    carriedOn: false,
    roomKnown: s.noBridge ? false : s.roomKnown,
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
    { ...outside(s), problem: code },
    [{ do: 'stopBridge' }, { do: 'cancel', timer: 'countdown' }, { do: 'cancel', timer: 'seatTimeout' }],
  ]
}

// --- what the window shows ------------------------------------------------

const plainName = (serverName: string): string => serverName.replace(/_+$/, '') || serverName

const isReady = (s: RoomState, u: BridgeUser): boolean =>
  u.me ? s.wantsReady && s.playerReady : u.ready && u.file !== null

/** Everybody who is really there. Who lost their connection for a moment is on the server's list twice for a while. */
export function present(s: RoomState): BridgeUser[] {
  return s.users.filter((u) => {
    const f = s.friends[u.name]
    const newer = f?.session && s.users.some((v) => v !== u && s.friends[v.name]?.session === f.session && (s.friends[v.name]?.n ?? 0) > f.n)
    return u.me || !(s.oldNames.includes(u.name) || newer)
  })
}

const missing = (s: RoomState): BridgeUser[] => present(s).filter((u) => !isReady(s, u))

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

export function peopleOf(s: RoomState): Person[] {
  const people = present(s).map((u): Person => {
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
    canStartOver: canStartOver(s),
  }
}
