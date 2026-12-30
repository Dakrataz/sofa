import { describe, expect, it } from 'vitest'
import { invite, isEasyToGuess, newRoomName, readInvite, tidyRoom } from '../../src/shared/rooms.ts'
import { ROOM_MAX } from '../../src/shared/types.ts'

describe('rooms', () => {
  it('makes a friendly name that fits', () => {
    const longest = newRoomName((below) => below - 1)
    expect(newRoomName(() => 0)).toBe('cozy-otter-aaaaa-aaaaa')
    for (let i = 0; i < 500; i++) {
      const name = newRoomName((below) => Math.floor(Math.random() * below))
      expect(name.length).toBeLessThanOrEqual(ROOM_MAX)
      expect(tidyRoom(name)).toBe(name)
      expect(isEasyToGuess(name)).toBe(false)
    }
    expect(longest).toMatch(/^[a-z]+-[a-z]+(-[a-z0-9]{5}){2}$/)
  })
  it('knows which names others could have too', () => {
    for (const easy of ['friday-anime', 'Friday Party', 'cozy-otter', 'sofa', 'otter-7k3f9', 'cozy-otter-7k3f9-m2xq8-more', 'alex-and-mia-2026']) expect(isEasyToGuess(easy), easy).toBe(true)
    // Rooms from before 1.0 had half of the letters. Nobody has to leave them
    for (const fine of ['cozy-otter-7k3f9', 'Cozy-Otter-7k3f9-m2xq8', '', '  ']) expect(isEasyToGuess(fine), fine).toBe(false)
  })
  it('finds the room in an invite, also inside a longer message', () => {
    expect(readInvite(invite('cozy-otter-7k3f9'))).toBe('cozy-otter-7k3f9')
    expect(readInvite(`hey!! ${invite('cozy-otter-7k3f9')}\n\nsee you at 8`)).toBe('cozy-otter-7k3f9')
    expect(readInvite('friday-anime')).toBe('friday-anime')
  })
  it('puts friends into the same room, however they write it', () => {
    expect(tidyRoom('  Friday  Anime ')).toBe('friday-anime')
    expect(tidyRoom('FRIDAY-anime')).toBe('friday-anime')
    expect(tidyRoom('   ')).toBe('')
  })
})
