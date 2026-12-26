/** What the main process and the window tell each other. No paths and no processes in here. */

export const LOOK_COUNT = 5
export const NAME_MAX = 14
export const ROOM_MAX = 24

export interface Profile {
  name: string
  room: string
  look: number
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

export interface Person {
  /** unique in the room, not for showing */
  id: string
  name: string
  look: number
  me: boolean
  status: string
  tone: Tone
}

/** start → seating → waiting → counting → film → waiting */
export type Phase = 'start' | 'seating' | 'waiting' | 'counting' | 'film'

export type MainButton = 'ready' | 'undo' | 'start' | 'join' | 'show'

/** Everything the window needs to draw itself. It never works anything out about the room. */
export interface AppState {
  phase: Phase
  room: string
  video: Video | null
  /** the second line under the title, such as "Episode 4, carries on from 08:42" */
  subtitle: string
  people: Person[]
  button: { action: MainButton; label: string; enabled: boolean }
  /** "Start without Theo", or null while nobody is missing */
  startWithout: string | null
  count: number
  /** a short sentence about what just happened, or null */
  note: string | null
  problem: ProblemCode | null
}

export interface SofaApi {
  getProfile(): Promise<Profile>
  newRoomName(): Promise<string>
  chooseVideo(): Promise<VideoResult>
  useDroppedVideo(file: File): Promise<VideoResult>
  takeSeat(profile: Profile): Promise<void>
  press(button: MainButton): void
  startWithout(): void
  leave(): void
  retry(): void
  /** closes the problem card without trying again */
  dismiss(): void
  copyInvite(): Promise<void>
  openLogFolder(): void
  onState(listener: (state: AppState) => void): () => void
}
