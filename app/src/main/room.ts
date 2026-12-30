/**
 * What happens in the room. Pure functions: a state and something that happened go in, the new state and a list of
 * things to do come out. Nothing in here starts a program, opens a file or waits. Syncing is Syncplay's job.
 */
import { clock, episodeText, lengthDifference, readFilmName } from '../shared/film.ts'
import { texts } from '../shared/texts.ts'
import { isNewer, tidyVersion } from '../shared/versions.ts'
import {
  LOOK_COUNT,
  NAME_MAX,
  POSES,
  REACTION_COUNT,
  REASONS,
  THEME_COUNT,
  WEAR_COUNT,
  WISHES,
  type AppState,
  type ChatLine,
  type FilmState,
  type Language,
  type Languages,
  type MainButton,
  type More,
  type Person,
  type Phase,
  type Pose,
  type ProblemCode,
  type Profile,
  type Reason,
  type Rest,
  type Tone,
  type Video,
  type Wish,
} from '../shared/types.ts'
import type { BridgeCommand, BridgeEvent, BridgeUser } from './protocol.ts'

/** My video. The window only ever gets `video`. */
/** Said when it is shown, because the language can change in between. */
type Sentence = () => string

export interface MyVideo {
  /** read again when the language changes */
  video: () => Video
  /** to compare it with the others */
  fileName: string
  path: string
  /** in seconds, 0 if unknown */
  duration: number
  /** where we stopped last time */
  place: number | null
  /** the file with the next episode, if I have it */
  next: string | null
}

/** What a friend's app tells about them. The server may rename "Alex" to "Alex_", so the name comes along. */
interface Friend {
  name: string
  look: number
  wears: number
  asleep: boolean
  watching: boolean
  /** Stays the same when the connection drops and the server knows them under a new name */
  session: string
  /** of their Sofa. Empty for 0.1.0, which does not tell */
  version: string
  /** After episode 4, this is 5 for somebody who has the next one, and -5 for somebody who does not. Otherwise 0. */
  next: number
  /** who came later has a higher number */
  n: number
}

/** After an episode: "One more?" */
interface Round {
  /** the number of the one that would come next */
  episode: number
  /** what I picked */
  mine: Wish | null
  /** What everybody picked, by their name on the server, and my own under ME. This never leaves room.ts. */
  wishes: Record<string, Wish>
  /** Do I sleep, as far as the others know? Like the answers, this counts from when the server passed it on. */
  asleep: boolean
  /** everybody has answered, but I don't have the file yet */
  finding: boolean
}

/** Somebody who is not there any more. "back": they are, but the film is still stopped because of them. */
interface Gone {
  id: string
  name: string
  look: number
  wears: number
  session: string
  how: 'lost' | 'left' | 'back'
}

/** How the room looks. Everybody tells what they know, and the choice with the highest turn is the newest one. */
interface Decor {
  theme: number
  turn: number
  /** The session of who chose it. Decides when two people choose at the same moment, the same way for everyone. */
  by: string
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
  note: Sentence | null
  problem: ProblemCode | null
  /** film windows that ended before they were ready, one after the other */
  failedStarts: number
  /** the bridge ended because the film is gone, and waits for another one */
  noBridge: boolean
  /** The film has ended, but the pause has not arrived here yet. 'lead': after that my app takes the room to 0:00. */
  ending: 'no' | 'lead' | 'follow'

  /** my own, see Friend */
  session: string
  version: string
  /** no mouse and no keys for a while */
  asleep: boolean
  decor: Decor
  /** Who waves or reacts on the sofa right now. My own is under ME, because the server may rename me. */
  moods: Record<string, { pose: Pose; n: number }>
  /** names the server had for me before my connection dropped. It takes a while to notice that they are nobody. */
  oldNames: string[]
  round: Round | null
  /** I said "one more", so I am ready as soon as that film is there */
  keen: boolean
  /** what the note says while the next film loads, and after it */
  later: Sentence | null
  /** the server has told us where the room is */
  roomKnown: boolean
  /** this film was already taken to where we stopped last time, or did not need it */
  carriedOn: boolean
  /** my app moves the film right now. Syncplay can lose a "play" that comes in the same moment */
  moving: boolean
  /** The first one who said "I stopped at 12:34". Everybody hears it first from the same person. */
  offer: { me: boolean; place: number } | null
  /** Somebody took this film to the beginning on purpose, so nobody may move it away from there. */
  anew: boolean

  /** Seconds until a break is over. 0: it is over, but the film does not go on by itself. */
  rest: number | null
  /** the room of an invite that somebody clicked on */
  invited: string | null

  // --- on top of the film ---
  /** why the film is stopped. Null while nobody stopped it, such as right before the start. */
  stop: { by: string | null; me: boolean; reason: Reason | null; welcome: boolean; /** and we went back a little */ rewound?: true; /** who ended the break */ back?: string } | null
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
  /** 1 to 5, on the sofa. On top of the film the script reports it, see `onFilm`. */
  | { type: 'react'; kind: number }
  | { type: 'theme'; theme: number }
  | { type: 'wish'; wish: Wish }
  /** what the folder of the film `of` says about the next episode */
  | { type: 'next'; of: string; next: string | null }
  /** somebody picked the next episode by hand. `episode` is what its name says */
  | { type: 'found'; next: string; episode: number | null }
  | { type: 'light'; on: boolean }
  | { type: 'language'; language: Language }
  | { type: 'asleep'; asleep: boolean }
  /** somebody clicked on a friend on the sofa */
  | { type: 'poke'; id: string }
  /** so many seconds are left of the break */
  | { type: 'rest'; left: number }
  | { type: 'stretch'; longer: boolean }
  /** somebody clicked on an invite, in the browser */
  | { type: 'invited'; room: string }
  | { type: 'answerInvite'; go: boolean }
  /** the mood with this number is over */
  | { type: 'calm'; n: number }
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
  /** blinks in the taskbar, for somebody who is doing something else */
  | { do: 'callApp' }
  /** starts to count, from the beginning. 0: stops */
  | { do: 'rest'; seconds: number }
  /** for the next time: where we stopped in this film, the chosen languages and the chosen room */
  | { do: 'rememberPlace' }
  | { do: 'rememberProfile' }
  | { do: 'rememberLanguages' }
  | { do: 'lookForNext' }
  | { do: 'openNext' }
  /** find out whether it is the internet or the server, then report a problem */
  | { do: 'diagnose' }
  | { do: 'timer'; timer: Timer; ms: number }
  | { do: 'cancel'; timer: Timer }
  /** several people can react at once, so each mood has its own end */
  | { do: 'calm'; n: number; ms: number }

export type Step = [RoomState, Effect[]]

export const COUNT_STEP = 800
const SEAT_TIMEOUT = 25_000
const NOTE_TIME = 7_000
const MAX_FAILED_STARTS = 3
export const MOOD_TIME = 4_000
const TURN_MAX = 9_999
const ME = ''
const CHAT_LINES = 4
/** "Wait, what happened?" */
const BACK_AGAIN = 15
/** in seconds. Before that nobody has seen anything yet */
const BEGINNING = 5
const PLACE_MAX = 360_000
/** Everything about a break is in seconds. A minute is the step to change it by */
const MINUTE = 60
const REST_MAX = 60 * MINUTE
/** what somebody can choose who stopped the film */
export const BREAKS = [5, 10] as const
/** "Short break" after an episode */
const REST_AFTER_EPISODE = 5 * MINUTE
/** the first Sofa that can be poked */
const POKES_SINCE = '0.4.0'
const EPISODE_MAX = 9_999
const OFFLINE: Sentence = () => texts.note.offline
const RELOADING: Sentence = () => texts.note.reloading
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
  version: '',
  asleep: false,
  decor: { theme: profile.theme, turn: 0, by: '' },
  moods: {},
  oldNames: [],
  round: null,
  keen: false,
  later: null,
  roomKnown: false,
  carriedOn: false,
  moving: false,
  offer: null,
  anew: false,
  rest: null,
  invited: null,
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
  decor: { theme: profile.theme, turn: 0, by: s.session },
  session: s.session,
  version: s.version,
  languages: s.languages,
  invited: s.invited,
})

const send = (command: BridgeCommand): Effect => ({ do: 'send', command })

/** Who I am and which room I see, for the other apps. 0.1.0 reads the first four, 0.2.0 all but the last. */
const introduce = (s: RoomState): Effect => {
  const { name, look, wears } = s.profile
  const { theme, turn, by } = s.decor
  const next = s.round && !s.round.finding ? [s.mine?.next ? s.round.episode : -s.round.episode] : []
  return send({ cmd: 'signal', kind: 'look', data: [name, look, s.phase === 'film' ? 1 : 0, s.session, s.version, wears, s.asleep ? 1 : 0, theme, turn, by, ...next] })
}

export const seated = (s: RoomState): boolean => s.phase === 'waiting' || s.phase === 'counting' || s.phase === 'film'

function say(s: RoomState, note: Sentence): Step {
  return [{ ...s, note }, [{ do: 'timer', timer: 'noteTimeout', ms: NOTE_TIME }]]
}

/** Somebody moves for a moment. */
function move(s: RoomState, who: string, pose: Pose): Step {
  const n = s.n + 1
  return [{ ...s, n, moods: { ...s.moods, [who]: { pose, n } } }, [{ do: 'calm', n, ms: MOOD_TIME }]]
}

export function step(s: RoomState, input: Input): Step {
  const [next, effects] = happen(s, input)
  const [settled, more] = settleRound(next)
  const [last, film] = opensAlone(settled) ? openFilm({ ...settled, starter: true }) : [settled, []]
  return [last, more.length + film.length > 0 ? [...effects, ...more, ...film] : effects]
}

/** Nobody to wait for, and no countdown: the film opens as soon as it is at the right spot. */
const opensAlone = (s: RoomState): boolean =>
  s.profile.solo && s.phase === 'waiting' && s.wantsReady && s.online && s.playerReady && s.carriedOn && !s.moving && s.ending === 'no'

function happen(s: RoomState, input: Input): Step {
  switch (input.type) {
    case 'seat':
      return [
        { ...outside(s, input.profile), mine: input.mine, phase: 'seating', invited: null, wantsReady: input.profile.solo },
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
      return canStartOver(s) ? [{ ...s, position: 0, anew: true, moving: true }, [send({ cmd: 'seek', position: 0 })]] : [s, []]

    case 'video':
      return onNewVideo(s, input.mine)

    case 'badVideo':
      // Whatever they pick instead is a new decision
      return s.phase === 'waiting' ? say({ ...s, keen: false, later: null }, () => texts.start.hint.unreadable) : [s, []]

    case 'react':
      return canReact(s) && isReaction(input.kind) ? [s, [send({ cmd: 'signal', kind: 'react', data: input.kind })]] : [s, []]

    case 'theme': {
      if (!seated(s) || !isBelow(THEME_COUNT, input.theme) || input.theme === s.decor.theme) return [s, []]
      const decor: Decor = { theme: input.theme, turn: Math.min(s.decor.turn + 1, TURN_MAX), by: s.session }
      const next = { ...s, decor, profile: { ...s.profile, theme: input.theme } }
      return [next, [...(s.online ? [introduce(next)] : []), { do: 'rememberProfile' }]]
    }

    case 'wish': {
      if (!s.round || s.round.finding || !s.online || s.phase !== 'waiting') return [s, []]
      const next = { ...s, round: { ...s.round, mine: input.wish } }
      return [next, tellWish(next)]
    }

    case 'next': {
      if (!s.mine || s.mine.path !== input.of || s.mine.next === input.next) return [s, []]
      const next = { ...s, mine: { ...s.mine, next: input.next } }
      return [next, s.round && s.online ? [introduce(next)] : []]
    }

    case 'found': {
      if (!s.round || !s.mine || s.phase !== 'waiting') return [s, []]
      if (input.episode !== null && input.episode !== s.round.episode) {
        const [has, wanted] = [input.episode, s.round.episode]
        return say(s, () => texts.more.wrong(has, wanted))
      }
      const next = { ...s, mine: { ...s.mine, next: input.next } }
      return s.round.finding ? [{ ...next, round: null }, [{ do: 'openNext' }]] : [next, s.online ? [introduce(next)] : []]
    }

    case 'light':
      return input.on === s.profile.light ? [s, []] : [{ ...s, profile: { ...s.profile, light: input.on } }, [{ do: 'rememberProfile' }]]

    case 'language':
      return [{ ...s, profile: { ...s.profile, language: input.language } }, [{ do: 'rememberProfile' }]]

    case 'asleep': {
      if (s.phase !== 'waiting' || input.asleep === s.asleep) return [s, []]
      const next = { ...s, asleep: input.asleep }
      return [next, s.online ? [introduce(next)] : []]
    }

    case 'poke': {
      const friend = s.phase === 'waiting' && s.online && s.users.find((u) => u.name === input.id)
      return friend && canPoke(s, friend) ? [s, [send({ cmd: 'signal', kind: 'poke', data: friend.name })]] : [s, []]
    }

    case 'rest':
      if (s.rest === null) return [s, [{ do: 'rest', seconds: 0 }]]
      return [{ ...s, rest: input.left }, input.left === 0 && s.phase === 'waiting' ? [{ do: 'callApp' }] : []]

    case 'stretch':
      return s.phase === 'waiting' ? [s, stretch(s, input.longer)] : [s, []]

    case 'invited':
      if (s.phase !== 'start' && !s.profile.solo && input.room === s.profile.room) return [{ ...s, invited: null }, [{ do: 'focusApp' }]]
      return [{ ...s, invited: input.room }, [{ do: 'focusApp' }]]

    case 'answerInvite':
      return input.go && s.phase !== 'start' ? step(s, { type: 'leave' }) : [{ ...s, invited: null }, []]

    case 'calm':
      return [{ ...s, moods: Object.fromEntries(Object.entries(s.moods).filter(([, mood]) => mood.n !== input.n)) }, []]

    case 'leave':
      return [
        outside(s),
        [{ do: 'stopBridge' }, { do: 'cancel', timer: 'countdown' }, { do: 'cancel', timer: 'seatTimeout' }],
      ]

    case 'retry': {
      if (!s.problem) return [s, []]
      const next = { ...s, problem: null }
      const pointless = s.problem === 'file_unreadable' || !s.mine || !(s.profile.name || s.profile.solo) || s.phase !== 'start'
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
      if (s.phase !== 'seating') return [s, []]
      return s.profile.solo ? onProblem(s, 'player_failed') : [s, [{ do: 'diagnose' }]]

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
          { ...s, online: false, phase, count: 0, note: OFFLINE, stop: null, early: null, gone: [], asking: false, waiting: false },
          [{ do: 'cancel', timer: 'countdown' }, { do: 'cancel', timer: 'noteTimeout' }],
        ]
      }
      const phase = s.phase === 'seating' ? 'waiting' : s.phase
      const note = s.note === OFFLINE ? null : s.note
      const there: RoomState = { ...s, online: true, phase, note, stop: s.phase === 'film' ? { by: null, me: false, reason: null, welcome: true } : null }
      const [next, waving] = s.phase === 'seating' ? move(there, ME, 'wave') : [there, []]
      const effects: Effect[] = [{ do: 'cancel', timer: 'seatTimeout' }, introduce(next), ...waving]
      if (s.wantsReady && !s.keen) effects.push(send({ cmd: 'ready', value: true }))
      return [next, [...effects, ...tellWish(next)]]
    }

    case 'player_ready': {
      const [next, effects] = carryOn({ ...s, playerReady: true, failedStarts: 0, keen: false, note: s.note === RELOADING ? null : s.note })
      return [next, s.keen && s.wantsReady ? [...effects, send({ cmd: 'ready', value: true })] : effects]
    }

    case 'users': {
      const before = new Set(s.users.map((u) => u.name))
      const myOldName = s.users.find((u) => u.me)?.name
      const myName = e.users.find((u) => u.me)?.name
      const renamed = myOldName !== undefined && myName !== undefined && myOldName !== myName
      const newcomers = e.users.filter((u) => !u.me && !before.has(u.name)).map((u) => u.name)
      // Right after I came, the list may still grow by people who have been here for long. They don't wave.
      const settled = s.carriedOn && s.phase === 'waiting'
      let [next, effects] = carryOn({ ...s, users: e.users, oldNames: renamed ? [...s.oldNames, myOldName] : s.oldNames })
      if (settled && newcomers.length > 0) next = settleDecor(next)
      if (newcomers.length > 0 && s.online) effects = [introduce(next), ...(s.rest ? [tellBreak('is', s.rest)] : []), ...effects]
      for (const name of settled ? newcomers.filter((name) => !isBack(next, name)) : []) {
        const [moved, more] = move(next, name, 'wave')
        next = moved
        effects = [...effects, ...more]
      }
      return [next, effects]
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
      if (s.phase === 'waiting') return [{ ...s, position: e.position, moving: false, anew: s.playerReady && e.position < BEGINNING }, []]
      if (s.phase !== 'film' || e.by === null) return [s, []]
      const rewound = s.stop?.reason === 'what' && s.stop.by === e.by && e.position < s.position
      const stop: RoomState['stop'] = s.stop && rewound ? { ...s.stop, rewound } : s.stop
      const line = texts.film.jumped(clock(e.position))
      const last = s.chat[s.chat.length - 1]
      // Ten times "+10" is one jump
      const chat = last?.jump && last.who === nameOf(s, e.by, e.me) ? s.chat.slice(0, -1) : s.chat
      const next = write({ ...s, chat, stop }, e.by, e.me, line)
      return [{ ...next, chat: next.chat.map((l) => (l.n === next.n ? { ...l, jump: true } : l)) }, []]
    }

    case 'chat':
      return e.text.trim() ? [write(s, e.from, e.me, e.text.trim()), []] : [s, []]

    case 'film':
      return onFilm(s, e.action, e.data)

    case 'ended': {
      if (s.phase !== 'film') return [s, []]
      // The room goes back to the beginning, or the next episode would open at the end. But pause first: Syncplay
      // sends "playing" or "paused" along with a jump, and the film would go on from there, out of sight.
      const [next, effects] = backToTheSofa(ask({ ...s, ending: s.paused ? 'no' : 'lead' }), () => texts.note.ended)
      const rewind: Effect[] = s.paused ? [send({ cmd: 'seek', position: 0 })] : [send({ cmd: 'pause' })]
      return [forgetPlace({ ...next, position: 0 }), [send({ cmd: 'signal', kind: 'ended' }), ...rewind, ...effects, { do: 'rememberPlace' }]]
    }

    case 'signal':
      return onSignal(s, e.from, e.me, e.kind, e.data)

    case 'user_gone': {
      const friend = s.friends[e.name]
      const name = nameOf(s, e.name, false)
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
        const gone: Gone = { id: e.name, name, look: friend?.look ?? 1, wears: friend?.wears ?? 0, session: friend?.session ?? '', how }
        const told: RoomState = { ...next, gone: [...s.gone.filter((g) => g.id !== e.name && !same(g, gone)), gone], asking: true, waiting: false, stop: null }
        return returned ? [told, []] : say(told, () => (e.reason === 'left' ? texts.note.left(name) : texts.note.lost(name)))
      }
      if (returned) return [next, []]
      return seated(s) ? say(next, () => (e.reason === 'left' ? texts.note.left(name) : texts.note.lost(name))) : [next, []]
    }

    case 'error':
      if (e.code !== 'server_unreachable') return onProblem(s, e.code)
      return s.profile.solo ? onProblem(s, 'player_failed') : [s, [{ do: 'stopBridge' }, { do: 'diagnose' }]]

    case 'started':
    case 'chat':
    case 'log':
      return [s, []]
  }
  return [s, []] // a newer bridge may know more events
}

function onSignal(s: RoomState, from: string, me: boolean, kind: string, data: unknown): Step {
  if (kind === 'look' && me && s.round && Array.isArray(data)) return [{ ...s, round: { ...s.round, asleep: data[6] === 1 } }, []]
  if (kind === 'look' && !me && Array.isArray(data)) {
    const [name, look, watching, session, version, wears, asleep, theme, turn, by, more] = data as unknown[]
    if (typeof name !== 'string' || !name.trim() || typeof look !== 'number') return [s, []]
    const known = s.friends[from]
    const friend: Friend = {
      name: name.trim().slice(0, NAME_MAX),
      look: look >= 0 && look < LOOK_COUNT ? Math.floor(look) : 0,
      wears: isBelow(WEAR_COUNT, wears) ? wears : 0,
      asleep: asleep === 1,
      watching: watching === 1,
      session: typeof session === 'string' ? session.slice(0, 12) : '',
      version: tidyVersion(version),
      next: typeof more === 'number' && isBelow(EPISODE_MAX + 1, Math.abs(more)) ? more : 0,
      n: known?.n ?? s.n,
    }
    const theirs: Decor | null = isBelow(THEME_COUNT, theme) && isBelow(TURN_MAX + 1, turn) && typeof by === 'string' ? { theme, turn, by: by.slice(0, 12) } : null
    const next: RoomState = { ...s, n: s.n + 1, friends: { ...s.friends, [from]: friend }, decor: theirs && isNewerDecor(theirs, s.decor) ? theirs : s.decor }
    if (s.phase !== 'film') {
      // They were not asked yet when I answered
      const again = friend.next !== 0 && !known?.next ? tellWish(next) : []
      if (s.moods[from]?.pose !== 'wave' || !isBack(next, from)) return [next, again]
      const { [from]: _, ...moods } = s.moods // only the connection was gone for a moment
      return [{ ...next, moods }, again]
    }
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
  if (kind === 'react' && isReaction(data)) {
    if (s.phase === 'film') return [{ ...s, n: s.n + 1, pop: { n: s.n + 1, kind: data, who: nameOf(s, from, me) } }, []]
    const pose = POSES[POSES.length - 1 - REACTION_COUNT + data]
    return s.phase === 'waiting' && pose ? move(s, me ? ME : from, pose) : [s, []]
  }
  if (kind === 'vote' && s.round && !s.round.finding && Array.isArray(data) && data[0] === s.round.episode) {
    const wish = isBelow(WISHES.length, data[1]) ? WISHES[data[1]] : undefined
    return wish ? [{ ...s, round: { ...s.round, wishes: { ...s.round.wishes, [me ? ME : from]: wish } } }, []] : [s, []]
  }
  if (kind === 'break' && Array.isArray(data)) return onBreak(s, from, me, data[0], data[1])
  if (kind === 'poke' && s.phase === 'waiting') {
    const whom = s.users.find((u) => u.name === data)
    const id = whom?.me ? ME : (whom?.name ?? '')
    if (!whom || whom.name === from || s.moods[id]?.pose === 'poke') return [s, []]
    const [moved, effects] = move(s, id, 'poke')
    const call: Effect[] = whom.me ? [...effects, { do: 'callApp' }] : effects
    if (s.later || s.note === RELOADING) return [moved, call] // more important
    const [name, friend] = [nameOf(s, from, me), nameOf(s, whom.name, whom.me)]
    const [told, more] = say(moved, () => (whom.me ? texts.poke.you(name) : texts.poke.friend(name, friend)))
    return [told, [...call, ...more]]
  }
  if (kind === 'reason' && s.phase === 'film') {
    const reason = data === 'sofa' ? data : REASONS.find((known) => known === data)
    if (!reason) return [s, []]
    const told = write(s, from, me, texts.film.does[reason])
    if (s.stop?.by === from) return [{ ...told, stop: { ...s.stop, reason } }, []]
    return s.paused ? [s, []] : [{ ...told, early: { by: from, reason } }, []]
  }
  if (kind === 'place' && s.phase === 'waiting' && s.mine && !s.offer && isBelow(PLACE_MAX, data) && data >= BEGINNING) {
    const file = s.users.find((u) => u.name === from)?.file
    if (me) return [{ ...s, offer: { me, place: data } }, []]
    return file && sameFilm(file.name, s.mine.fileName) ? agree({ ...s, offer: { me, place: data } }) : [s, []]
  }
  if (kind === 'count' && s.phase === 'waiting' && s.wantsReady && s.playerReady) {
    return [
      { ...s, phase: 'counting', count: 3, starter: me, note: null },
      [{ do: 'timer', timer: 'countdown', ms: COUNT_STEP }],
    ]
  }
  if (kind === 'ended' && !me && s.phase === 'film') {
    const [next, effects] = backToTheSofa(ask({ ...s, position: 0, ending: s.paused ? 'no' : 'follow' }), () => texts.note.ended)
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
      return s.phase === 'waiting' ? [{ ...s, wantsReady: false, keen: false }, [send({ cmd: 'ready', value: false })]] : [s, []]
    case 'start':
      if (s.profile.solo) {
        if (s.phase !== 'waiting') return [s, []]
        // The second press counts in any case, whatever the film is still doing
        return s.wantsReady && s.online && s.playerReady ? openFilm({ ...s, starter: true }) : [{ ...s, wantsReady: true }, []]
      }
      return canStart(s) && missing(s).length === 0 ? [s, [send({ cmd: 'signal', kind: 'count' })]] : [s, []]
    case 'join': {
      if (s.phase !== 'waiting' || !s.playerReady || !filmIsOn(s)) return [s, []]
      const [open, effects] = openFilm({ ...s, starter: false, wantsReady: true })
      const next: RoomState = { ...open, rest: s.paused ? s.rest : null, stop: s.paused ? { by: null, me: false, reason: null, welcome: false } : null }
      return [next, [send({ cmd: 'ready', value: true }), ...effects]]
    }
    case 'show':
      return s.phase === 'film' ? [s, [{ do: 'showFilm' }]] : [s, []]
  }
}

function openFilm(s: RoomState): Step {
  const next: RoomState = { ...s, phase: 'film', count: 0, note: null, ...nobodyStopped, gone: [], pop: null, asleep: false, moods: {}, round: null, keen: false, later: null, rest: null, expected: s.users.filter((u) => !u.me && u.ready).map((u) => u.name) }
  const effects: Effect[] = [{ do: 'cancel', timer: 'countdown' }, { do: 'showFilm' }]
  if (s.starter) effects.push(send({ cmd: 'play' }))
  return [next, [...effects, introduce(next)]]
}

const nobodyStopped = { stop: null, early: null, asking: false, waiting: false } as const

/** The film runs: every card about a stop is over. Who is still away stays away. */
const goesOn = (s: RoomState): RoomState =>
  s.stop || s.early || s.asking || s.rest !== null ? { ...s, ...nobodyStopped, rest: null, gone: s.gone.filter((g) => g.how === 'lost') } : s

const tellBreak = (what: 'start' | 'is' | 'more' | 'back', seconds = 0): Effect => send({ cmd: 'signal', kind: 'break', data: [what, seconds] })

const canStretch = (rest: number, longer: boolean): boolean => (longer ? rest <= REST_MAX - MINUTE : rest > MINUTE)
/** Tells how much, not how long the break is then: two friends may press at the same moment, and both of them count. */
const stretch = (s: RoomState, longer: boolean): Effect[] =>
  s.online && s.rest !== null && canStretch(s.rest, longer) ? [tellBreak('more', longer ? MINUTE : -MINUTE)] : []

/** Somebody did something about the break. All apps count by themselves, and start when the server passes this on. */
function onBreak(s: RoomState, from: string, me: boolean, what: unknown, seconds: unknown): Step {
  if (s.phase !== 'waiting' && !(s.phase === 'film' && s.paused)) return [s, []]
  const lasts = (next: RoomState, rest: number): Step => [{ ...next, rest }, [{ do: 'rest', seconds: rest }]]
  const tell = (text: string): RoomState => {
    const last = s.chat[s.chat.length - 1]
    // Three more minutes are one line
    return s.phase !== 'film' || (last?.text === text && last.who === nameOf(s, from, me)) ? s : write(s, from, me, text)
  }
  // "is" is for somebody who came during the break. Who knows about it already knows better
  if (what === 'start' || (what === 'is' && s.rest === null)) return isBelow(REST_MAX + 1, seconds) && seconds > 0 ? lasts(s, seconds) : [s, []]
  if (s.rest === null) return [s, []]
  if (what === 'more' && (seconds === MINUTE || seconds === -MINUTE)) {
    const longer = seconds > 0
    return canStretch(s.rest, longer) ? lasts(tell(longer ? texts.rest.longer : texts.rest.shorter), s.rest + seconds) : [s, []]
  }
  if (what === 'back') return [{ ...tell(texts.film.isBack), rest: null, stop: s.stop && { ...s.stop, back: nameOf(s, from, me) } }, [{ do: 'rest', seconds: 0 }]]
  return [s, []]
}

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
    const [next, effects] = backToTheSofa(inTheCredits(s) ? ask(s) : s, closed(s))
    return [next, [...pause, ...effects]]
  }
  if (!s.online) return [s, []]
  // "Skip the ending", and nothing comes after it
  if (action === 'finish') return onBridge(s, { event: 'ended' })
  if (action === 'react' && typeof data === 'number') return [s, [send({ cmd: 'signal', kind: 'react', data })]]
  if (action === 'chat' && typeof data === 'string' && data.trim()) {
    return [s, [send({ cmd: 'chat', text: [...data.trim()].slice(0, CHAT_MAX).join('') })]]
  }
  if (action === 'card') {
    if (data === 'carry_on' || data === 'without') return s.paused ? [s, [send({ cmd: 'play' })]] : [s, []]
    if (data === 'wait') return [{ ...s, waiting: true }, []]
    if (data === 'less' || data === 'more') return [s, stretch(s, data === 'more')]
    if (data === 'back') return [s, s.stop?.me && s.rest ? [tellBreak('back')] : []]
    const minutes = BREAKS.find((minutes) => data === `break${minutes}`)
    if (minutes) return [s, s.stop?.me && s.rest === null ? [tellBreak('start', minutes * MINUTE)] : []]
    if (s.stop?.me && REASONS.some((reason) => reason === data)) {
      const why = send({ cmd: 'signal', kind: 'reason', data })
      if (data !== 'what' || s.stop.rewound) return [s, [why]]
      return [{ ...s, stop: { ...s.stop, rewound: true } }, [why, send({ cmd: 'seek', position: Math.max(0, s.position - BACK_AGAIN) })]]
    }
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

/** The bridge knows the real name a moment before their app introduces itself. */
export function nameOf(s: RoomState, id: string, me: boolean): string {
  if (me) return s.profile.name || texts.start.you
  const shown = s.users.find((u) => u.name === id)?.shown?.trim().slice(0, NAME_MAX)
  return s.friends[id]?.name ?? (shown || id)
}

/** The same person, maybe with a new name on the server. */
const same = (a: { session: string; name: string; look: number }, b: { session: string; name: string; look: number }): boolean =>
  a.session || b.session ? a.session === b.session : a.name === b.name && a.look === b.look

// --- carry on where we stopped ----------------------------------------------

/** At the beginning there is nothing to remember, and during the credits the film is over. */
function placeAt(position: number, duration: number): number | null {
  const credits = Math.min(600, duration * 0.08)
  return position < BEGINNING || (duration > 0 && position > duration - credits) ? null : Math.floor(position)
}

/** Who goes back to the sofa now has seen the episode. */
const inTheCredits = (s: RoomState): boolean => s.position >= BEGINNING && s.mine !== null && placeAt(s.position, s.mine.duration) === null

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

// --- how the room looks -------------------------------------------------------

const isBelow = (end: number, value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < end
const isReaction = (value: unknown): value is number => isBelow(REACTION_COUNT + 1, value) && value > 0
const canReact = (s: RoomState): boolean => s.phase === 'waiting' && s.online

const isNewerDecor = (a: Decor, b: Decor): boolean => (a.turn === b.turn ? a.by > b.by : a.turn > b.turn)

/** I was here first, so newcomers find the room as I see it, and don't bring their own. */
const settleDecor = (s: RoomState): RoomState => (s.decor.turn === 0 ? { ...s, decor: { ...s.decor, turn: 1 } } : s)

/** The server has them under a new name, but they never really left. */
function isBack(s: RoomState, name: string): boolean {
  const session = s.friends[name]?.session
  return Boolean(session) && Object.entries(s.friends).some(([id, f]) => id !== name && f.session === session)
}

/** The first one with this film in an empty room takes the room to where we stopped. All others follow the room. */
function carryOn(s: RoomState): Step {
  if (s.carriedOn || s.phase !== 'waiting' || !s.playerReady || !s.online || !s.roomKnown || !s.mine || !s.users.length) return [s, []]
  const alone = present(s).every((u) => u.me)
  const next = { ...(alone ? settleDecor(s) : s), carriedOn: true }
  const { place } = s.mine
  if (place === null || !isAtBeginning(s)) return [next, []]
  if (!othersHave(s, s.mine.fileName)) return takeTo(next, place)
  // Somebody else has it open too. Have they been here for long, and want to begin at 0:00? Or did all of us just come
  // back, each thinking that the other one was first? Only they know. So I say where I stopped, and leave it to them.
  return s.offer ? agree(next) : [next, [send({ cmd: 'signal', kind: 'place', data: place })]]
}

const isAtBeginning = (s: RoomState): boolean => s.position < BEGINNING && !filmIsOn(s)
const takeTo = (s: RoomState, place: number): Step => [{ ...s, position: place, moving: true }, [send({ cmd: 'seek', position: place })]]

/**
 * A friend stopped at this place. Who also stopped somewhere in this film takes the room there. Whoever has not seen
 * any of it, or wanted to start from the beginning, does nothing.
 */
const agree = (s: RoomState): Step =>
  s.offer && !s.offer.me && s.carriedOn && s.online && s.playerReady && !s.anew && s.mine && s.mine.place !== null && isAtBeginning(s) ? takeTo(s, s.offer.place) : [s, []]

// --- one more? ----------------------------------------------------------------

/** The episode is over. Films without a number have no next one. */
function ask(s: RoomState): RoomState {
  const episode = s.mine ? readFilmName(s.mine.fileName).episode : null
  if (episode === null || episode >= EPISODE_MAX) return s
  return { ...s, round: { episode: episode + 1, mine: null, wishes: {}, asleep: false, finding: false } }
}

/** Only for the apps. No screen and no log ever shows who said what. */
const tellWish = ({ round }: RoomState): Effect[] =>
  round?.mine && !round.finding ? [send({ cmd: 'signal', kind: 'vote', data: [round.episode, WISHES.indexOf(round.mine)] })] : []

/** Friends who are asked the same. Not the ones with an older Sofa, and nobody who came later. */
const asked = (s: RoomState, round: Round): BridgeUser[] =>
  present(s).filter((u) => !u.me && Math.abs(s.friends[u.name]?.next ?? 0) === round.episode)

const nextText = (s: RoomState, round: Round): string =>
  episodeText({ title: '', season: s.mine ? readFilmName(s.mine.fileName).season : null, episode: round.episode }) ?? ''

/**
 * Once everybody who is awake has answered, the quietest wish counts. All apps get the answers in the same order from
 * the server, so all of them come to the same result.
 */
function settleRound(s: RoomState): Step {
  const { round, mine } = s
  if (!round || round.finding || !mine || s.phase !== 'waiting' || !s.online || filmIsOn(s)) return [s, []]
  const people = [{ id: ME, asleep: round.asleep }, ...asked(s, round).map((u) => ({ id: u.name, asleep: isAsleep(s, u) }))]
  if (people.some(({ id, asleep }) => !asleep && !round.wishes[id])) return [s, []]
  const wishes = people.flatMap(({ id }) => round.wishes[id] ?? [])
  const result = WISHES.findLast((wish) => wishes.includes(wish))
  if (!result) return [s, []]

  const quiet: Effect = { do: 'cancel', timer: 'noteTimeout' }
  if (result === 'enough') {
    const next = { ...s, round: null, note: () => texts.more.enough }
    return [next, [quiet, introduce(next)]]
  }
  const note: Sentence = () => (result === 'more' ? texts.more.next(nextText(s, round)) : texts.more.pause)
  const next: RoomState = {
    ...s,
    note,
    later: note,
    keen: result === 'more' && round.mine === 'more',
    round: mine.next ? null : { ...round, finding: true },
    rest: result === 'break' ? REST_AFTER_EPISODE : s.rest,
  }
  const count: Effect[] = result === 'break' ? [{ do: 'rest', seconds: REST_AFTER_EPISODE }] : []
  return [next, [quiet, introduce(next), ...count, ...(mine.next ? [{ do: 'openNext' } as const] : [])]]
}

function moreOf(s: RoomState): More | null {
  const { round, mine } = s
  if (!round || !mine || s.phase !== 'waiting' || filmIsOn(s)) return null
  const t = texts.more
  const episode = nextText(s, round)
  const friends = asked(s, round)
  if (round.finding) return { title: t.title, text: t.notHere(episode), hint: '', answers: [], find: true, enabled: true }
  const lacking = friends.filter((u) => (s.friends[u.name]?.next ?? 0) < 0).map((u) => nameOf(s, u.name, false))
  // The last episode, or nobody has more of them
  if (!mine.next && lacking.length === friends.length) return null
  return {
    title: t.title,
    text: [mine.next ? t.ready(episode) : t.notHere(episode), ...(lacking.length > 0 ? [t.missing(lacking)] : [])].join(' '),
    hint: friends.length === 0 ? '' : round.mine ? t.waiting : t.secret,
    // Who watches alone just stops the film for a break
    answers: WISHES.filter((wish) => !(s.profile.solo && wish === 'break')).map((wish) => ({ wish, label: t.answers[wish], on: round.mine === wish })),
    find: !mine.next,
    enabled: s.online,
  }
}

const canStartOver = (s: RoomState): boolean =>
  s.phase === 'waiting' && s.online && s.playerReady && s.position >= BEGINNING && s.ending === 'no' && !filmIsOn(s)

const closed = (s: RoomState): Sentence => () => (s.profile.solo ? texts.note.closedAlone : texts.note.closed)

function backToTheSofa(s: RoomState, note: Sentence): Step {
  const [next, effects] = say({ ...s, phase: 'waiting', wantsReady: false, starter: false, ...nobodyStopped, gone: [] }, note)
  return [
    next,
    [
      send({ cmd: 'window', visible: false }),
      send({ cmd: 'ready', value: false }),
      introduce(next),
      { do: 'focusApp' },
      ...effects,
      ...(next.round ? [{ do: 'lookForNext' } as const] : []),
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
    moving: false,
    offer: null,
    anew: false,
    asleep: false,
    moods: {},
    ...nobodyStopped,
    gone: [],
  }
  const effects: Effect[] = [{ do: 'cancel', timer: 'countdown' }, { do: 'startBridge' }]
  if (!watched) return [next, effects]
  const [told, more] = say(inTheCredits(s) ? ask(next) : next, closed(s))
  return [told, [...effects, { do: 'focusApp' }, ...more, ...(told.round ? [{ do: 'lookForNext' } as const] : [])]]
}

function onNewVideo(s: RoomState, mine: MyVideo): Step {
  if (s.phase === 'start') return [{ ...s, mine }, []]
  if (s.phase !== 'waiting') return [s, []]
  const before = s.mine && readFilmName(s.mine.fileName)
  const now = readFilmName(mine.fileName)
  const otherFilm = !before || before.title !== now.title || before.season !== now.season || before.episode !== now.episode
  // Never pull friends back to the beginning: not when they watch, and not when they have this film open already
  const fromStart = otherFilm && !filmIsOn(s) && !othersHave(s, mine.fileName)
  // Somebody who still looked for the next episode may have picked something else in the end
  const agreed = !s.round || now.episode === s.round.episode
  const next: RoomState = {
    ...s,
    mine,
    keen: s.keen && agreed,
    wantsReady: s.keen && agreed,
    round: null,
    later: null,
    playerReady: false,
    position: fromStart ? 0 : s.position,
    problem: null,
    note: (agreed && s.later) || RELOADING,
    noBridge: false,
    carriedOn: false,
    moving: false,
    offer: null,
    anew: false,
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
    if (s.profile.solo) return s.asleep ? [t.asleep, 'plain'] : [texts.start.thatIsYou, 'plain']
  } else {
    if (!u.file) return [t.looking, 'busy']
    if (u.sameFile === false) return [howDifferent(s, u.file), 'busy']
    if (s.friends[u.name]?.watching) return [t.watching, 'good']
  }
  if (isReady(s, u)) return [t.ready, 'good']
  return isAsleep(s, u) ? [t.asleep, 'plain'] : [t.notReady, 'busy']
}

/** Not somebody who watches already, or whose Sofa would not show it. */
const canPoke = (s: RoomState, u: BridgeUser): boolean => {
  const friend = s.friends[u.name]
  return s.phase === 'waiting' && s.online && !u.me && friend !== undefined && !friend.watching && friend.version !== '' && !isNewer(POKES_SINCE, friend.version)
}

export const restOf = (s: RoomState): Rest | null =>
  s.rest === null ? null : { title: s.rest === 0 ? texts.rest.over : texts.rest.title, time: clock(s.rest), less: canStretch(s.rest, false), more: canStretch(s.rest, true) }

const isAsleep = (s: RoomState, u: BridgeUser): boolean => (u.me ? s.asleep : s.friends[u.name]?.asleep === true)

function poseOf(s: RoomState, u: BridgeUser): Pose {
  // Behind the film nobody moves. It needs the whole computer.
  if (s.phase === 'film' || s.friends[u.name]?.watching) return 'sit'
  if (isAsleep(s, u)) return 'sleep'
  return isReady(s, u) ? 'eat' : 'sit'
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

/** Null while nobody told us: a friend who just came, or one with plain Syncplay. */
const versionOf = (s: RoomState, u: BridgeUser): string | null => (u.me ? s.version : (s.friends[u.name]?.version ?? null))

export function peopleOf(s: RoomState): Person[] {
  const versions = present(s).flatMap((u) => versionOf(s, u) ?? [])
  const people = present(s).map((u): Person => {
    const friend = s.friends[u.name]
    const version = versionOf(s, u)
    const mood = s.moods[u.me ? ME : u.name]
    const known = statusOf(s, u)
    const [status, tone] = !u.me && mood?.pose === 'wave' && (!u.file || known[0] === texts.status.notReady) ? [texts.status.joined, known[1]] : known
    return {
      id: u.name,
      me: u.me,
      name: nameOf(s, u.name, u.me),
      look: u.me ? s.profile.look : (friend?.look ?? 1),
      wears: u.me ? s.profile.wears : (friend?.wears ?? 0),
      pose: mood?.pose ?? poseOf(s, u),
      beat: mood?.n ?? 0,
      status,
      tone,
      older: version !== null && versions.some((v) => isNewer(v, version)),
      canPoke: canPoke(s, u),
    }
  })
  if (!people.some((p) => p.me)) {
    const { look, wears } = s.profile
    const mood = s.moods[ME]
    people.push({ id: '', me: true, name: nameOf(s, ME, true), look, wears, pose: mood?.pose ?? 'sit', beat: mood?.n ?? 0, status: texts.status.looking, tone: 'busy', older: false, canPoke: false })
  }
  // I sit on the left, and nobody changes seats when somebody else arrives
  return people.sort((a, b) => Number(b.me) - Number(a.me) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
}

function buttonOf(s: RoomState): AppState['button'] {
  const make = (action: MainButton, enabled = true): AppState['button'] => ({ action, label: texts.button[action], enabled })
  if (s.phase === 'film') return make('show')
  if (s.profile.solo) {
    const opening = s.wantsReady && !(s.online && s.playerReady)
    return { action: 'start', label: opening ? texts.start.going : texts.start.watch, enabled: !opening }
  }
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
  const place = s.position >= BEGINNING && s.ending === 'no' ? texts.room.carriesOn(clock(s.position)) : null
  const line = [episode, place].filter(Boolean).join(', ') || s.mine.video().details
  return line.charAt(0).toUpperCase() + line.slice(1)
}

/** Not in the first second: friends who are here already may still be missing in the list. */
const isLonely = (s: RoomState): boolean =>
  !s.profile.solo && s.phase === 'waiting' && s.online && s.carriedOn && !s.round && s.rest === null && present(s).every((u) => u.me)

export function view(s: RoomState): AppState {
  const others = missing(s).filter((u) => !u.me)
  const names = others.map((u) => nameOf(s, u.name, false))
  return {
    phase: s.phase,
    room: s.profile.room,
    solo: s.profile.solo,
    theme: s.decor.theme,
    canReact: canReact(s) && !s.profile.solo,
    video: s.mine?.video() ?? null,
    subtitle: subtitleOf(s),
    people: seated(s) ? peopleOf(s) : [],
    button: buttonOf(s),
    more: moreOf(s),
    rest: s.phase === 'waiting' ? restOf(s) : null,
    invited: s.invited,
    startWithout: canStart(s) && names.length > 0 ? texts.room.startWithout(names) : null,
    count: s.count,
    note: s.note?.() ?? null,
    lonely: isLonely(s) ? texts.room.lonely : null,
    problem: s.problem,
    canStartOver: canStartOver(s),
  }
}
