/** Links that open Sofa. They can come from anybody. */
import { describe, expect, it } from 'vitest'
import { desktopFile, roomIn } from '../../src/main/links.ts'
import { emptyRoom, step, view, type Effect, type Input, type RoomState } from '../../src/main/room.ts'
import { invite, readInvite, readLink, tidyRoom } from '../../src/shared/rooms.ts'

const profile = { name: 'Alex', room: 'cozy-otter-7k3f9', solo: false, look: 0, wears: 0, theme: 0, light: false, language: null }

describe('the link', () => {
  it('brings everybody into the same room, whatever it is called', () => {
    for (const room of ['cozy-otter-7k3f9', 'freitag-für-müde', '映画の部屋', 'a&b=c?d#e/f%20', '100%', '<b>x</b>', "o'neil"]) {
      const link = /https:\S+/.exec(invite(room))?.[0] ?? ''
      expect(readLink(link)).toBe(room)
      expect(tidyRoom(link)).toBe(room)
      expect(readLink(`sofa://room/${encodeURIComponent(room)}`)).toBe(room)
      expect(link).toMatch(/^[\x21-\x7e]+$/) // chats end a link at the first strange letter
    }
  })
  it('is found in a message, and the last line still counts', () => {
    expect(readInvite('look: https://dakrataz.github.io/sofa/#paper-crane-12 see you')).toBe('paper-crane-12')
    expect(readInvite(invite('paper-crane-12'))).toBe('paper-crane-12')
    expect(readInvite('SOFA://room/paper-crane-12/')).toBe('paper-crane-12') // Windows and browsers may change it like this
  })
  it('only ever gives a tidy name of a room', () => {
    expect(readLink('sofa://room/%0A%0D%00Evil%20%20Room')).toBe('evil-room')
    expect(readLink(`sofa://room/${'x'.repeat(5000)}`)).toHaveLength(32)
    for (const nothing of ['sofa://room/', 'sofa://room/%20', 'sofa://room/%E0%A4%A', 'sofa://other/x', 'sofa:room/x', 'https://dakrataz.github.io/sofa/', 'https://example.org/sofa/#x', 'x sofa://room/y', '']) expect(readLink(nothing)).toBeNull()
  })
  it('is found between the things that a program starts with', () => {
    expect(roomIn(['C:\\Sofa\\Sofa.exe', '--allow-file-access-from-files', '--', 'sofa://room/friday'])).toBe('friday')
    expect(roomIn(['C:\\Sofa\\Sofa.exe', '--original-process-start-time=1'])).toBeNull()
  })
})

it('Linux gets a program with any name right', () => {
  const lines = desktopFile('/home/mia/My "Films"/100% $HOME `x` a\\b/Sofa.AppImage').split('\n')
  expect(lines).toContain('Exec=env "/home/mia/My \\\\"Films\\\\"/100%% \\\\$HOME \\\\`x\\\\` a\\\\\\\\b/Sofa.AppImage" %u')
  expect(lines).toContain('TryExec=/home/mia/My "Films"/100% $HOME `x` a\\\\b/Sofa.AppImage')
  expect(lines).toContain('MimeType=x-scheme-handler/sofa;')
  expect(desktopFile('/home/mia/My films/Sofa.AppImage')).toContain('\nExec="/home/mia/My films/Sofa.AppImage" %u\n')
  expect(desktopFile('/home/mia/Downloads/Sofa.AppImage')).toContain('\nExec=/home/mia/Downloads/Sofa.AppImage %u\n')
})

describe('an invite', () => {
  let s: RoomState
  const on = (input: Input): Effect[] => {
    const [next, effects] = step(s, input)
    s = next
    return effects
  }
  const mine = { fileName: 'Paper Birds - 04.mkv', path: 'C:/films/x.mkv', duration: 1420, place: null, next: null, video: () => ({ title: 'Paper Birds', episode: '', details: '' }) }
  const sit = (): void => {
    s = emptyRoom(profile)
    on({ type: 'seat', profile, mine })
    on({ type: 'bridge', event: { event: 'connection', online: true } })
  }

  it('waits on the start screen until the window has taken it', () => {
    s = emptyRoom(profile)
    expect(on({ type: 'invited', room: 'friday' })).toEqual([{ do: 'focusApp' }])
    expect(view(s)).toMatchObject({ phase: 'start', invited: 'friday' })
    on({ type: 'answerInvite', go: false })
    expect(view(s)).toMatchObject({ phase: 'start', invited: null })
  })
  it('only shows the window to somebody who sits there already', () => {
    sit()
    expect(on({ type: 'invited', room: profile.room })).toEqual([{ do: 'focusApp' }])
    expect(view(s)).toMatchObject({ phase: 'waiting', invited: null })
  })
  it('asks before it takes somebody out of another room', () => {
    sit()
    on({ type: 'invited', room: 'friday' })
    expect(view(s)).toMatchObject({ phase: 'waiting', invited: 'friday', room: profile.room })
    on({ type: 'answerInvite', go: false })
    expect(view(s)).toMatchObject({ phase: 'waiting', invited: null })
    on({ type: 'invited', room: 'friday' })
    expect(on({ type: 'answerInvite', go: true }).map((e) => e.do)).toContain('stopBridge')
    expect(view(s)).toMatchObject({ phase: 'start', invited: 'friday' })
    on({ type: 'seat', profile: { ...profile, room: 'friday' }, mine })
    expect(view(s).invited).toBeNull()
  })
})
