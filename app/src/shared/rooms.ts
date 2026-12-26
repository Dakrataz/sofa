/** Room names and invites. */
import { ROOM_MAX } from './types.ts'
import { texts } from './texts.ts'

const FIRST = ['cozy', 'happy', 'sleepy', 'sunny', 'brave', 'fluffy', 'silly', 'quiet', 'lucky', 'tiny', 'jolly', 'fuzzy']
const SECOND = ['otter', 'panda', 'fox', 'whale', 'owl', 'koala', 'crane', 'tiger', 'mole', 'robin', 'hedgehog', 'seal']
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789' // without the ones that look alike: i l o 0 1

/** "cozy-otter-7k3f9": friendly, but nobody can guess it. */
export function newRoomName(random: (below: number) => number): string {
  const pick = <T>(from: ArrayLike<T>): T => from[random(from.length)] as T
  return `${pick(FIRST)}-${pick(SECOND)}-${Array.from({ length: 5 }, () => pick(LETTERS)).join('')}`
}

/** "Friday Anime" and "friday-anime" have to be the same room, or friends sit alone without knowing why. */
export function tidyRoom(text: string): string {
  return readInvite(text).trim().toLowerCase().replace(/\s+/g, '-').slice(0, ROOM_MAX)
}

/** Finds the room in a pasted invite. Any other text comes back as it is. */
export function readInvite(text: string): string {
  const found = [...text.matchAll(/(?:room|raum):[ \t]*(\S+)/gi)].at(-1)
  return found?.[1] ?? text
}

export const invite = (room: string): string => texts.invite(room)
