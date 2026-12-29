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
export const tidyRoom = (text: string): string => tidyName(readInvite(text))

const tidyName = (room: string): string => room.trim().toLowerCase().replace(/\s+/g, '-').slice(0, ROOM_MAX)

/**
 * The page that opens Sofa, or offers it for download. The room is behind the "#", which browsers keep to themselves.
 * See docs/page.js.
 */
export const PAGE = 'https://dakrataz.github.io/sofa/'
const LINKS = [`${PAGE}#`, 'sofa://room/']

function decoded(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch {
    return '' // somebody cut the link in the middle of a letter
  }
}

/** The room in a link such as sofa://room/cozy-otter-7k3f9, or null. Everybody can make such a link, so trust nothing in it. */
export function readLink(text: string): string | null {
  const start = LINKS.find((link) => text.toLowerCase().startsWith(link))
  if (!start) return null
  const room = decoded(/^[^\s/?#]*/.exec(text.slice(start.length))?.[0] ?? '')
  return tidyName(room.replace(/[\p{C}\p{Z}]+/gu, ' ')) || null
}

/** Finds the room in a pasted invite, or in the link alone. Any other text comes back as it is. */
export function readInvite(text: string): string {
  const found = [...text.matchAll(/(?:room|raum):[ \t]*(\S+)/gi)].at(-1)
  return found?.[1] ?? text.split(/\s+/).map(readLink).find((room) => room !== null) ?? text
}

export const invite = (room: string): string => texts.invite(room, `${PAGE}#${encodeURIComponent(room)}`)
