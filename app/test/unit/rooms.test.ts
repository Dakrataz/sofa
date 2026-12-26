import { describe, expect, it } from 'vitest'
import { invite, newRoomName, readInvite, tidyRoom } from '../../src/shared/rooms.ts'
import { ROOM_MAX } from '../../src/shared/types.ts'

describe('rooms', () => {
  it('makes a friendly name that fits', () => {
    const longest = newRoomName((below) => below - 1)
    expect(newRoomName(() => 0)).toBe('cozy-otter-aaaaa')
    for (let i = 0; i < 500; i++) {
      const name = newRoomName((below) => Math.floor(Math.random() * below))
      expect(name.length).toBeLessThanOrEqual(ROOM_MAX)
      expect(tidyRoom(name)).toBe(name)
    }
    expect(longest).toMatch(/^[a-z]+-[a-z]+-[a-z0-9]{5}$/)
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
