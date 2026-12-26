import { beforeEach, describe, expect, it } from 'vitest'
import type { BridgeCommand, BridgeEvent, BridgeUser } from '../../src/main/protocol.ts'
import { emptyRoom, step, view, type Effect, type Input, type MyVideo, type RoomState } from '../../src/main/room.ts'

const FILE = 'Harbour of Paper Birds - 04.mkv'
const video = (fileName = FILE): MyVideo => ({ fileName, path: `C:/films/${fileName}`, video: { title: 'Harbour of Paper Birds', episode: 'Episode 4', details: '4K HDR, 23:40, untouched quality' } })
const profile = { name: 'Alex', room: 'cozy-otter-7k3f9', look: 0 }

let s: RoomState
let effects: Effect[]

const on = (input: Input): Effect[] => {
  ;[s, effects] = step(s, input)
  return effects
}
const bridge = (event: BridgeEvent): Effect[] => on({ type: 'bridge', event })
const sent = (list = effects): BridgeCommand[] => list.flatMap((e) => (e.do === 'send' ? [e.command] : []))
const did = (what: Effect['do'], list = effects): boolean => list.some((e) => e.do === what)
const status = (name: string): string | undefined => view(s).people.find((p) => p.name === name)?.status

const user = (name: string, more: Partial<BridgeUser> = {}): BridgeUser => ({
  name, me: name.startsWith('Alex'), ready: false, file: { name: FILE, duration: 1420 }, sameFile: true, ...more,
})
const signal = (from: string, kind: string, data: unknown = null): Effect[] =>
  bridge({ event: 'signal', from, me: from.startsWith('Alex'), kind, data })

/** Alex sits in the room, the film is loaded, and these friends are there. */
function sit(...friends: BridgeUser[]): void {
  s = emptyRoom(profile)
  on({ type: 'seat', profile, mine: video() })
  bridge({ event: 'users', users: [user('Alex')] })
  bridge({ event: 'connection', online: true })
  bridge({ event: 'player_ready' })
  bridge({ event: 'users', users: [user('Alex'), ...friends] })
}
function count(): void {
  signal('Alex', 'count')
  on({ type: 'countdown' })
  on({ type: 'countdown' })
  on({ type: 'countdown' })
}

beforeEach(() => sit())

describe('taking a seat', () => {
  it('starts the bridge, then sits down once the server answers', () => {
    s = emptyRoom(profile)
    expect(did('startBridge', on({ type: 'seat', profile, mine: video() }))).toBe(true)
    expect(view(s).phase).toBe('seating')
    bridge({ event: 'connection', online: true })
    expect(view(s).phase).toBe('waiting')
    expect(sent()).toContainEqual({ cmd: 'signal', kind: 'look', data: ['Alex', 0, 0] })
    expect(status('Alex')).toBe('Looking for the file')
  })
  it('asks what is wrong when nobody answers', () => {
    s = emptyRoom(profile)
    on({ type: 'seat', profile, mine: video() })
    expect(did('diagnose', on({ type: 'seatTimeout' }))).toBe(true)
    expect(did('stopBridge', on({ type: 'problem', code: 'no_internet' }))).toBe(true)
    expect(view(s)).toMatchObject({ phase: 'start', problem: 'no_internet' })
    expect(did('startBridge', on({ type: 'retry' }))).toBe(true)
    expect(view(s)).toMatchObject({ phase: 'seating', problem: null })
  })
  it('does not blame the player when the server is the problem', () => {
    s = emptyRoom(profile)
    on({ type: 'seat', profile, mine: video() })
    bridge({ event: 'error', code: 'server_unreachable' })
    expect(effects).toEqual([{ do: 'stopBridge' }, { do: 'diagnose' }])
    expect(view(s).problem).toBeNull()
  })
  it('ignores an old timeout once everybody sits', () => {
    expect(on({ type: 'seatTimeout' })).toEqual([])
  })
  it('explains a missing player and a bridge that just stops', () => {
    for (const [event, problem] of [[{ event: 'error', code: 'player_missing' }, 'player_missing'], [null, 'player_failed']] as const) {
      s = emptyRoom(profile)
      on({ type: 'seat', profile, mine: video() })
      if (event) bridge(event)
      else on({ type: 'bridgeEnded' })
      expect(view(s)).toMatchObject({ phase: 'start', problem })
    }
  })
})

describe('friends', () => {
  it('shows the four kinds of status', () => {
    sit(
      user('Jonas', { ready: true }),
      user('Mia', { sameFile: false, file: { name: FILE, duration: 1444 } }),
      user('Nora'),
      user('Theo', { file: null, sameFile: null }),
    )
    expect(['Alex', 'Jonas', 'Mia', 'Nora', 'Theo'].map(status)).toEqual([
      'Not ready yet', 'Ready', 'Different file, 24 seconds longer', 'Not ready yet', 'Looking for the file',
    ])
  })
  it('names the episode, because episodes often have the same length', () => {
    sit(user('Mia', { sameFile: false, file: { name: 'Harbour of Paper Birds - 05.mkv', duration: 1420 } }))
    expect(status('Mia')).toBe('Has episode 5')
    sit(user('Mia', { sameFile: false, file: { name: 'my copy.mkv', duration: 1420 } }))
    expect(status('Mia')).toBe('Different file')
  })
  it('introduces itself to newcomers, but not on every message', () => {
    expect(sent(bridge({ event: 'users', users: [user('Alex'), user('Mia')] }))).toEqual([
      { cmd: 'signal', kind: 'look', data: ['Alex', 0, 0] },
    ])
    expect(bridge({ event: 'users', users: [user('Alex'), user('Mia', { ready: true })] })).toEqual([])
  })
  it('shows the real name when the server had to rename somebody', () => {
    sit(user('Mia___'))
    expect(view(s).people[1]).toMatchObject({ name: 'Mia' })
    signal('Mia___', 'look', ['Mia_M', 3, 0])
    expect(view(s).people[1]).toMatchObject({ name: 'Mia_M', look: 3 })
  })
  it('keeps an introduction that arrives before the friend is on the list', () => {
    signal('Mia', 'look', ['Mia', 3, 1])
    bridge({ event: 'users', users: [user('Alex')] })
    bridge({ event: 'users', users: [user('Alex'), user('Mia')] })
    expect(view(s).people[1]).toMatchObject({ look: 3, status: 'Watching' })
    expect(view(s).button.action).toBe('join')
    bridge({ event: 'user_gone', name: 'Mia', reason: 'left' })
    bridge({ event: 'users', users: [user('Alex'), user('Mia')] })
    expect(view(s).people[1]).toMatchObject({ status: 'Not ready yet' }) // a new Mia has to introduce herself again
  })
  it('survives nonsense from other apps', () => {
    sit(user('Mia'))
    for (const data of [null, 7, 'x', [], [1, 2], ['', 1], ['Mia', 'x']]) signal('Mia', 'look', data)
    signal('Mia', 'look', ['A very long name indeed', 99, 'yes'])
    expect(view(s).people[1]).toMatchObject({ name: 'A very long na', look: 0, status: 'Not ready yet' })
    signal('Mia', 'something new', {})
    expect(bridge({ event: 'from the future' } as unknown as BridgeEvent)).toEqual([])
  })
  it('says who left and who lost connection', () => {
    sit(user('Mia_'))
    bridge({ event: 'user_gone', name: 'Mia_', reason: 'left' })
    expect(view(s).note).toBe('Mia left.')
    bridge({ event: 'user_gone', name: 'Mia_', reason: 'lost' })
    expect(view(s).note).toBe('Mia lost connection.')
    on({ type: 'noteTimeout' })
    expect(view(s).note).toBeNull()
  })
})

describe('ready and start', () => {
  it('goes from "I am ready" over "Waiting" to "Start for everyone"', () => {
    sit(user('Theo'))
    expect(view(s).button).toMatchObject({ action: 'ready', label: 'I am ready', enabled: true })
    expect(view(s).startWithout).toBeNull()
    expect(sent(on({ type: 'press', button: 'ready' }))).toEqual([{ cmd: 'ready', value: true }])
    expect(view(s).button).toMatchObject({ action: 'undo', label: 'Waiting' })
    expect(view(s).startWithout).toBe('Start without Theo')
    bridge({ event: 'users', users: [user('Alex', { ready: true }), user('Theo', { ready: true })] })
    expect(view(s).button).toMatchObject({ action: 'start', label: 'Start for everyone', enabled: true })
    expect(view(s).startWithout).toBeNull()
  })
  it('takes "ready" back', () => {
    sit(user('Theo'))
    on({ type: 'press', button: 'ready' })
    expect(sent(on({ type: 'press', button: 'undo' }))).toEqual([{ cmd: 'ready', value: false }])
    expect(view(s).button.action).toBe('ready')
  })
  it('names up to two missing friends', () => {
    sit(user('Mia'), user('Theo'))
    on({ type: 'press', button: 'ready' })
    expect(view(s).startWithout).toBe('Start without Mia and Theo')
    bridge({ event: 'users', users: [user('Alex'), user('Jonas'), user('Mia'), user('Theo')] })
    expect(view(s).startWithout).toBe('Start without 3 friends')
  })
  it('does not start for everyone while somebody is missing', () => {
    sit(user('Theo'))
    on({ type: 'press', button: 'ready' })
    expect(on({ type: 'press', button: 'start' })).toEqual([])
    expect(sent(on({ type: 'startWithout' }))).toEqual([{ cmd: 'signal', kind: 'count' }])
  })
  it('counts 3, 2, 1, and only the one who pressed start plays', () => {
    for (const starter of ['Alex', 'Mia']) {
      sit(user('Mia', { ready: true }))
      on({ type: 'press', button: 'ready' })
      signal(starter, 'count')
      const seen = [view(s).count]
      on({ type: 'countdown' })
      seen.push(view(s).count)
      signal('Mia', 'count') // both pressed at the same moment: the first one counts
      on({ type: 'countdown' })
      seen.push(view(s).count)
      expect(seen).toEqual([3, 2, 1])
      on({ type: 'countdown' })
      expect(view(s).phase).toBe('film')
      expect(did('showFilm')).toBe(true)
      expect(sent().some((c) => c.cmd === 'play')).toBe(starter === 'Alex')
      expect(sent()).toContainEqual({ cmd: 'signal', kind: 'look', data: ['Alex', 0, 1] })
    }
  })
  it('leaves people alone who are not ready', () => {
    sit(user('Mia', { ready: true }))
    signal('Mia', 'count')
    expect(view(s).phase).toBe('waiting')
    bridge({ event: 'playback', paused: false, position: 0.2 })
    expect(view(s)).toMatchObject({ phase: 'waiting', subtitle: 'The film is already running.', button: { action: 'join', enabled: true } })
  })
  it('goes along when somebody starts the hidden film without a countdown', () => {
    sit(user('Mia', { ready: true }))
    on({ type: 'press', button: 'ready' })
    bridge({ event: 'playback', paused: false, position: 0.2 })
    expect(view(s).phase).toBe('film')
    expect(sent().some((c) => c.cmd === 'play')).toBe(false)
  })
})

describe('joining late', () => {
  it('offers to join, also while the others have paused', () => {
    sit(user('Mia', { ready: true }))
    signal('Mia', 'look', ['Mia', 2, 1])
    expect(status('Mia')).toBe('Watching')
    expect(view(s).button).toMatchObject({ action: 'join', label: 'Join the film' })
    on({ type: 'press', button: 'join' })
    expect(view(s).phase).toBe('film')
    expect(did('showFilm')).toBe(true)
    expect(sent().some((c) => c.cmd === 'play')).toBe(false) // joining does not end the others' pause
  })
  it('waits until the own film is loaded', () => {
    s = emptyRoom(profile)
    on({ type: 'seat', profile, mine: video() })
    bridge({ event: 'connection', online: true })
    bridge({ event: 'playback', paused: false, position: 300 })
    expect(view(s).button).toMatchObject({ action: 'join', enabled: false })
  })
})

describe('the end of the film', () => {
  it('brings everybody back to the sofa, at the beginning', () => {
    sit(user('Mia', { ready: true }))
    on({ type: 'press', button: 'ready' })
    count()
    bridge({ event: 'playback', paused: true, position: 1420 })
    bridge({ event: 'ended' })
    expect(sent()).toEqual(expect.arrayContaining([
      { cmd: 'signal', kind: 'ended' }, { cmd: 'seek', position: 0 }, { cmd: 'window', visible: false }, { cmd: 'ready', value: false },
    ]))
    expect(did('focusApp')).toBe(true)
    bridge({ event: 'playback', paused: true, position: 0 })
    expect(view(s)).toMatchObject({ phase: 'waiting', note: 'That was it! What is next?', subtitle: 'Episode 4', button: { action: 'ready' } })
    expect(bridge({ event: 'ended' })).toEqual([])
  })
  it('goes back to the beginning only after everybody has stopped, or the film would play on out of sight', () => {
    sit(user('Mia', { ready: true }))
    on({ type: 'press', button: 'ready' })
    count()
    bridge({ event: 'playback', paused: false, position: 1419 })
    bridge({ event: 'ended' })
    expect(sent()).toContainEqual({ cmd: 'pause' })
    expect(sent().some((c) => c.cmd === 'seek')).toBe(false)
    bridge({ event: 'playback', paused: false, position: 1420 })
    expect(sent()).toEqual([])
    expect(view(s)).toMatchObject({ phase: 'waiting', subtitle: 'Episode 4', button: { action: 'ready' } })
    expect(sent(bridge({ event: 'playback', paused: true, position: 1420 }))).toEqual([{ cmd: 'seek', position: 0 }])
    expect(sent(bridge({ event: 'playback', paused: true, position: 1420 }))).toEqual([]) // once is enough
  })
  it('offers to join when a friend goes on watching after the end', () => {
    sit(user('Mia', { ready: true }))
    on({ type: 'press', button: 'ready' })
    count()
    bridge({ event: 'playback', paused: false, position: 1400 })
    signal('Mia', 'ended')
    expect(view(s).button.action).toBe('ready')
    on({ type: 'noteTimeout' })
    expect(view(s).button.action).toBe('join')
  })
  it('follows a friend whose film ended a moment earlier, without sending the room back twice', () => {
    sit(user('Mia', { ready: true }))
    on({ type: 'press', button: 'ready' })
    count()
    signal('Mia', 'ended')
    expect(view(s).phase).toBe('waiting')
    expect(sent().some((c) => c.cmd === 'seek')).toBe(false)
  })
  it('loads the next episode from the beginning', () => {
    on({ type: 'video', mine: video('Harbour of Paper Birds - 05.mkv') })
    expect(effects).toContainEqual({ do: 'load', fromStart: true })
    expect(view(s)).toMatchObject({ subtitle: 'Episode 5' })
    expect(status('Alex')).toBe('Looking for the file')
    bridge({ event: 'player_ready' })
    expect(view(s).note).toBeNull()
  })
  it('keeps the place for another copy of the same episode, and never disturbs friends who watch', () => {
    bridge({ event: 'playback', paused: true, position: 522 })
    on({ type: 'video', mine: video('Harbour.of.Paper.Birds.E04.2160p.mkv') })
    expect(effects).toContainEqual({ do: 'load', fromStart: false })
    expect(view(s).subtitle).toBe('Episode 4, carries on from 08:42')
    sit(user('Mia'))
    signal('Mia', 'look', ['Mia', 2, 1])
    on({ type: 'video', mine: video('Harbour of Paper Birds - 05.mkv') })
    expect(effects).toContainEqual({ do: 'load', fromStart: false })
  })
})

describe('things going wrong in the room', () => {
  it('comes back to the sofa when the film is closed, with a new hidden film', () => {
    sit(user('Mia', { ready: true }))
    on({ type: 'press', button: 'ready' })
    count()
    on({ type: 'bridgeEnded' })
    expect(did('startBridge')).toBe(true)
    expect(view(s)).toMatchObject({ phase: 'waiting', note: 'You closed the film. It is stopped for everyone.' })
    expect(view(s).button.enabled).toBe(false)
    bridge({ event: 'connection', online: true })
    expect(view(s).button).toMatchObject({ action: 'ready', enabled: true })
  })
  it('gives up when the player never starts', () => {
    on({ type: 'bridgeEnded' }) // this film was fine, somebody closed its window
    for (let i = 0; i < 2; i++) expect(did('startBridge', on({ type: 'bridgeEnded' }))).toBe(true)
    expect(view(s).problem).toBeNull()
    on({ type: 'bridgeEnded' })
    expect(view(s)).toMatchObject({ phase: 'start', problem: 'player_failed' })
    expect(did('stopBridge')).toBe(true)
  })
  it('sets "ready" again by itself after a lost connection', () => {
    sit(user('Mia', { ready: true }))
    on({ type: 'press', button: 'ready' })
    bridge({ event: 'connection', online: false })
    expect(view(s)).toMatchObject({ note: 'Lost the connection. Trying again.', startWithout: null })
    expect(view(s).button.action).toBe('undo')
    on({ type: 'noteTimeout' })
    expect(view(s).note).not.toBeNull() // stays as long as it is true
    expect(sent(bridge({ event: 'connection', online: true }))).toContainEqual({ cmd: 'ready', value: true })
    expect(view(s).note).toBeNull()
  })
  it('stops the countdown when the connection drops', () => {
    on({ type: 'press', button: 'ready' })
    signal('Alex', 'count')
    bridge({ event: 'connection', online: false })
    expect(view(s)).toMatchObject({ phase: 'waiting', count: 0 })
    expect(on({ type: 'countdown' })).toEqual([])
  })
  it('stays in the room when a film does not open', () => {
    bridge({ event: 'error', code: 'file_unreadable' })
    expect(view(s)).toMatchObject({ phase: 'waiting', problem: 'file_unreadable' })
    on({ type: 'video', mine: video() })
    expect(view(s).problem).toBeNull()
  })
  it('only mentions a wrong pick, because the film in the room is still fine', () => {
    on({ type: 'press', button: 'ready' })
    on({ type: 'badVideo' })
    expect(view(s)).toMatchObject({ note: 'This video does not open. Try another one.', problem: null })
    expect(status('Alex')).toBe('Ready')
  })
  it('waits for another film when this one is gone, instead of trying again and again', () => {
    bridge({ event: 'error', code: 'file_unreadable' })
    expect(on({ type: 'bridgeEnded' })).toEqual([])
    expect(did('startBridge', on({ type: 'video', mine: video() }))).toBe(true)
  })
  it('leaves the room and keeps the video for the next one', () => {
    expect(did('stopBridge', on({ type: 'leave' }))).toBe(true)
    expect(view(s)).toMatchObject({ phase: 'start', people: [], video: { title: 'Harbour of Paper Birds' } })
  })
  it('does not listen to buttons that are not there', () => {
    for (const button of ['start', 'join', 'show'] as const) expect(on({ type: 'press', button })).toEqual([])
    s = emptyRoom(profile)
    for (const button of ['ready', 'undo', 'start', 'join', 'show'] as const) expect(on({ type: 'press', button })).toEqual([])
    expect(on({ type: 'startWithout' })).toEqual([])
    expect(on({ type: 'retry' })).toEqual([])
  })
})
