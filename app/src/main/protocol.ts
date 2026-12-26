/** The bridge's language, see bridge/PROTOCOL.md. */
export interface BridgeUser {
  name: string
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
  | { cmd: 'signal'; kind: string; data?: unknown }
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
