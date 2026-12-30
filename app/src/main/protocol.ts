/** The bridge's language, see bridge/PROTOCOL.md. */
import type { FilmState } from '../shared/types.ts'

export interface BridgeUser {
  /** made up, for the server */
  name: string
  /** the real one. Null for somebody who came into this room without its key, which no Sofa does */
  shown: string | null
  me: boolean
  ready: boolean
  file: { name: string; duration: number } | null
  sameFile: boolean | null
}

export type BridgeError = 'player_missing' | 'player_failed' | 'file_unreadable' | 'server_unreachable'

export type BridgeEvent =
  | { event: 'started'; protocol: number }
  | { event: 'connection'; online: boolean }
  | { event: 'player_ready' }
  | { event: 'users'; users: BridgeUser[] }
  | { event: 'playback'; paused: boolean; position: number }
  /** the room stopped or carries on. `by` is the name on the server, null when nobody did anything yet */
  | { event: 'pause'; paused: boolean; by: string | null; me: boolean; position: number }
  | { event: 'jump'; position: number; by: string | null; me: boolean }
  /** somebody pressed something on top of the film */
  | { event: 'film'; action: string; data: unknown }
  | { event: 'ended' }
  | { event: 'chat'; from: string; me: boolean; text: string }
  | { event: 'signal'; from: string; me: boolean; kind: string; data: unknown }
  | { event: 'user_gone'; name: string; reason: 'left' | 'lost' }
  | { event: 'error'; code: BridgeError }
  | { event: 'log'; level: 'info' | 'error'; text: string; critical?: boolean }

export type BridgeCommand =
  | { cmd: 'ready'; value: boolean }
  | { cmd: 'play' }
  | { cmd: 'pause' }
  | { cmd: 'seek'; position: number }
  | { cmd: 'chat'; text: string }
  | { cmd: 'signal'; kind: string; data?: unknown }
  | { cmd: 'film'; state: FilmState }
  | { cmd: 'window'; visible: boolean; fullscreen?: boolean; at?: [number, number] }
  | { cmd: 'load'; file: string; from_start: boolean }
  | { cmd: 'quit' }

/** One line of the bridge's output. Null for anything that is not an event. */
export function readEvent(line: string): BridgeEvent | null {
  try {
    const value: unknown = JSON.parse(line)
    if (typeof value === 'object' && value !== null && 'event' in value && typeof value.event === 'string') {
      return value as BridgeEvent
    }
  } catch {
    // not JSON
  }
  return null
}
