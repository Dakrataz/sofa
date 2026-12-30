/** What the main process and the window tell each other. No paths and no processes in here. */

export const LOOK_COUNT = 5
/** nothing, headphones, bow, party hat */
export const WEAR_COUNT = 4
/** orange living room, rainy apartment, cinema, cozy cabin */
export const THEME_COUNT = 4
export const NAME_MAX = 14
export const ROOM_MAX = 32

/** the languages Sofa speaks */
export type Language = 'en' | 'de'

export interface Profile {
  name: string
  room: string
  /** watches alone: no room, no friends and no internet */
  solo: boolean
  look: number
  /** 0: nothing */
  wears: number
  /** the room this person chose last */
  theme: number
  /** For a slow computer: nothing moves, and the film is easier to draw. Only for this person. */
  light: boolean
  /** null: the one of the computer */
  language: Language | null
}

/** The chosen video, as people see it. */
export interface Video {
  title: string
  episode: string | null
  /** "4K HDR, 23:40, untouched quality" */
  details: string
}

export type VideoResult = { ok: true; video: Video } | { ok: false; reason: 'cancelled' | 'unreadable' | 'player_missing' }

export type ProblemCode =
  | 'no_internet'
  | 'server_unreachable'
  | 'player_missing'
  | 'player_failed'
  | 'file_unreadable'

export type Tone = 'good' | 'busy' | 'plain'

/** What somebody does on the sofa. The last five belong to the reactions, in their order. */
export const POSES = ['sit', 'eat', 'sleep', 'wave', 'poke', 'heart', 'laugh', 'wow', 'cry', 'corn'] as const
export type Pose = (typeof POSES)[number]

export interface Person {
  /** unique in the room, not for showing */
  id: string
  name: string
  look: number
  wears: number
  pose: Pose
  /** a new number each time somebody reacts, so that the same movement can start again */
  beat: number
  me: boolean
  status: string
  tone: Tone
  /** somebody else in the room has a newer Sofa */
  older: boolean
  /** a click makes them wobble */
  canPoke: boolean
}

/** A break with a countdown, the same for everybody. */
export interface Rest {
  title: string
  /** "04:59" */
  time: string
  /** a minute can be taken away, or added */
  less: boolean
  more: boolean
}

/** The answers after an episode, from "I want to go on" to "I want to stop". The last one that somebody picks counts. */
export const WISHES = ['more', 'break', 'enough'] as const
export type Wish = (typeof WISHES)[number]

/** The card after an episode. What the others picked is not in here: nobody gets to know that. */
export interface More {
  title: string
  text: string
  hint: string
  /** empty when it is only about finding the file */
  answers: { wish: Wish; label: string; on: boolean }[]
  /** my own folder does not have it */
  find: boolean
  enabled: boolean
}

/** start → seating → waiting → counting → film → waiting */
export type Phase = 'start' | 'seating' | 'waiting' | 'counting' | 'film'

export type MainButton = 'ready' | 'undo' | 'start' | 'join' | 'show'

/** Everything the window needs to draw itself. It never works anything out about the room. */
export interface AppState {
  phase: Phase
  room: string
  /** I watch alone. Everything about friends is hidden */
  solo: boolean
  /** the same for everyone in the room */
  theme: number
  canReact: boolean
  video: Video | null
  /** the second line under the title, such as "Episode 4, carries on from 08:42" */
  subtitle: string
  people: Person[]
  button: { action: MainButton; label: string; enabled: boolean }
  /** "One more?", or null */
  more: More | null
  /** the countdown of a break, or null */
  rest: Rest | null
  /** Somebody clicked on the invite to this room. On the start screen it goes into the field, anywhere else Sofa asks first. */
  invited: string | null
  /** "Start without Theo", or null while nobody is missing */
  startWithout: string | null
  count: number
  /** a short sentence about what just happened, or null */
  note: string | null
  /** what somebody should know who sits in a room for friends without any friends, or null */
  lonely: string | null
  problem: ProblemCode | null
  /** the film would carry on somewhere in the middle, but could also start at 0:00 */
  canStartOver: boolean
}

// --- on top of the film -------------------------------------------------------
// The app sends a FilmState to our script in mpv (film/scripts/sofa), which draws it and answers with FilmActions.

export const REASONS = ['snacks', 'toilet', 'phone', 'what'] as const
/** Why somebody paused. "sofa": they went back to the waiting room. */
export type Reason = (typeof REASONS)[number] | 'sofa'
export const REACTION_COUNT = 5

/** The language somebody chose last time. The title tells two tracks of the same language apart. */
export interface TrackWish {
  lang: string
  title: string | null
}
export interface Languages {
  audio: TrackWish | null
  sub: TrackWish | { off: true } | null
}

export interface FilmCard {
  title: string
  text: string
  picture: 'cable' | null
  /** becomes a small label after a while, so that people can look at the picture */
  shrinks: boolean
  choices: { id: string; label: string; on: boolean }[]
  /** how long a break could take */
  breaks: { id: string; label: string }[]
  /** a break that everybody sees */
  rest: Omit<Rest, 'title'> | null
  buttons: { id: string; label: string; main: boolean; off?: boolean }[]
}

export interface ChatLine {
  /** counts up, so that the script knows which ones are new */
  n: number
  who: string
  /** RRGGBB */
  ink: string
  text: string
  /** somebody moved the film */
  jump?: true
}

export interface FilmState {
  words: Record<string, string>
  title: string
  episode: string
  online: boolean
  /** Nobody else is there: no chat, no reactions, no cards */
  solo: boolean
  /** no movement, for people who asked their computer or Sofa for that */
  quiet: boolean
  /** easier to draw, for a slow computer */
  light: boolean
  people: { look: number; wears: number; plate: string; away: boolean }[]
  chat: ChatLine[]
  /** the newest reaction. `kind` counts from 1, as Lua does */
  pop: { n: number; kind: number; who: string } | null
  card: FilmCard | null
  languages: Languages & { home: string[]; names: Record<string, string> }
}

export interface SofaApi {
  /** when the window opened */
  readonly language: Language
  getProfile(): Promise<Profile>
  newRoomName(): Promise<string>
  chooseVideo(): Promise<VideoResult>
  useDroppedVideo(file: File): Promise<VideoResult>
  takeSeat(profile: Profile): Promise<void>
  press(button: MainButton): void
  startWithout(): void
  startOver(): void
  /** 1 to 5 */
  react(kind: number): void
  /** changes the room for everyone in it */
  pickTheme(theme: number): void
  /** help a slow computer, or not */
  setLight(on: boolean): void
  setLanguage(language: Language): void
  /** one more, a break, or enough. Can be changed until everybody has answered */
  wish(wish: Wish): void
  /** a friend on the sofa wobbles */
  poke(id: string): void
  /** a minute more for the break, or one less */
  stretchBreak(longer: boolean): void
  /** On the start screen: the room is in the field now. In a room: go to the other one, or stay */
  answerInvite(go: boolean): void
  /** the next episode is in another folder */
  findNext(): Promise<void>
  leave(): void
  retry(): void
  /** closes the problem card without trying again */
  dismiss(): void
  copyInvite(): Promise<void>
  openLogFolder(): void
  /** a text without names, room, chat and films. False: that did not work */
  saveReport(): Promise<boolean>
  /** the number of a newer Sofa, or null. Waits for the answer from the internet */
  getUpdate(): Promise<string | null>
  /** opens the page with the newest Sofa in the browser */
  openDownload(): void
  onState(listener: (state: AppState) => void): () => void
}
