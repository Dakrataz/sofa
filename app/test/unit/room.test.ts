import { german } from '../../src/shared/texts.de.ts'
import { speak } from '../../src/shared/texts.ts'
import type { Language } from '../../src/shared/types.ts'
import { beforeEach, describe, expect, it } from 'vitest'
import type { BridgeCommand, BridgeEvent, BridgeUser } from '../../src/main/protocol.ts'
import { filmView } from '../../src/main/film-view.ts'
import { emptyRoom, step, view, type Effect, type Input, type MyVideo, type RoomState } from '../../src/main/room.ts'

const FILE = 'Harbour of Paper Birds - 04.mkv'
const video = (fileName = FILE): MyVideo => ({ fileName, path: `C:/films/${fileName}`, duration: 1420, place: null, next: null, video: () => ({ title: 'Harbour of Paper Birds', episode: 'Episode 4', details: '4K HDR, 23:40, untouched quality' }) })
const profile = { name: 'Alex', room: 'cozy-otter-7k3f9', solo: false, look: 0, wears: 0, theme: 0, light: false, language: null }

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
  name, shown: name.replace(/_+$/, ''), me: name.startsWith('Alex'), ready: false, file: { name: FILE, duration: 1420 }, sameFile: true, ...more,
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
    expect(sent()).toContainEqual({ cmd: 'signal', kind: 'look', data: ['Alex', 0, 0, '', '', 0, 0, 0, 0, ''] })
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
      { cmd: 'signal', kind: 'look', data: ['Alex', 0, 0, '', '', 0, 0, 0, 0, ''] },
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
  it('shows who has an older Sofa, the same for everybody', () => {
    const older = (): string[] => view(s).people.flatMap((p) => (p.older ? [p.name] : []))
    sit(user('Mia'), user('Theo'), user('Guest'))
    s = { ...s, version: '0.2.0' }
    expect(older()).toEqual([]) // nobody has told us yet
    signal('Mia', 'look', ['Mia', 3, 0, 'm', '0.2.0'])
    signal('Theo', 'look', ['Theo', 2, 0, 't']) // 0.1.0 does not say its version
    expect(older()).toEqual(['Theo'])
    signal('Mia', 'look', ['Mia', 3, 0, 'm', '0.10.0'])
    expect(older()).toEqual(['Alex', 'Theo'])
    expect(view(s).people.find((p) => p.name === 'Theo')?.status).toBe('Not ready yet') // it stops nobody
    signal('Mia', 'look', ['Mia', 3, 0, 'm', 'nonsense'])
    expect(older()).toEqual(['Mia', 'Theo'])
    on({ type: 'leave' })
    expect(s.version).toBe('0.2.0')
  })
  it('tells the others its version', () => {
    s = { ...s, version: '0.2.0' }
    bridge({ event: 'users', users: [user('Alex'), user('Mia')] })
    expect(sent()).toEqual([{ cmd: 'signal', kind: 'look', data: ['Alex', 0, 0, '', '0.2.0', 0, 0, 0, 0, ''] }])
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
      expect(sent()).toContainEqual({ cmd: 'signal', kind: 'look', data: ['Alex', 0, 1, '', '', 0, 0, 0, 0, ''] })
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
  it('says everything that is on the screen in the other language, once somebody chooses it', () => {
    const languages = (language: Language): Effect[] => {
      speak(language)
      return on({ type: 'language', language })
    }
    bridge({ event: 'connection', online: false })
    expect(view(s).note).toBe('Lost the connection. Trying again.')
    expect(did('rememberProfile', languages('de'))).toBe(true)
    expect(s.profile.language).toBe('de')
    expect(view(s)).toMatchObject({ note: 'Keine Verbindung. Wir versuchen es weiter.', button: { label: german.button.ready } })
    bridge({ event: 'connection', online: true }) // the note must also go away in the new language
    expect(view(s).note).toBeNull()
    languages('en')
    expect(view(s).button.label).toBe('I am ready')
  })
  it('does not listen to buttons that are not there', () => {
    for (const button of ['start', 'join', 'show'] as const) expect(on({ type: 'press', button })).toEqual([])
    s = emptyRoom(profile)
    for (const button of ['ready', 'undo', 'start', 'join', 'show'] as const) expect(on({ type: 'press', button })).toEqual([])
    expect(on({ type: 'startWithout' })).toEqual([])
    expect(on({ type: 'retry' })).toEqual([])
  })
})

// --- on top of the film ---

const film = () => filmView(s, { home: ['en'], names: {}, quiet: false })
const pause = (by: string | null, position = 522): Effect[] => {
  bridge({ event: 'pause', paused: true, by, me: by === 'Alex', position })
  return bridge({ event: 'playback', paused: true, position })
}
const play = (by = 'Alex', position = 522): Effect[] => {
  bridge({ event: 'pause', paused: false, by, me: by === 'Alex', position })
  return bridge({ event: 'playback', paused: false, position })
}
const press = (action: string, data?: unknown): Effect[] => bridge({ event: 'film', action, data })
const lines = (): string[] => film().chat.map((l) => `${l.who} ${l.text}`)
const buttons = (): string[] | undefined => film().card?.buttons.map((b) => b.label)

/** Everybody watches, at 08:42. */
function watch(...friends: string[]): void {
  sit(...friends.map((name) => user(name, { ready: true })))
  friends.forEach((name, i) => signal(name, 'look', [name, i + 1, 0, `s${name}`]))
  on({ type: 'press', button: 'ready' })
  count()
  play()
  friends.forEach((name, i) => signal(name, 'look', [name, i + 1, 1, `s${name}`]))
}

describe('a stopped film', () => {
  it('says who it was, and only that one can tell why', () => {
    watch('Mia')
    expect(film().card).toBeNull()
    pause('Mia')
    expect(film().card).toMatchObject({ title: 'Mia paused for everyone', text: 'The film is stopped for everyone at 08:42.', shrinks: true, choices: [] })
    play()
    expect(film().card).toBeNull()
    pause('Alex')
    expect(film().card?.title).toBe('You paused for everyone')
    expect(film().card?.choices.map((c) => c.label)).toEqual(['Snacks', 'Toilet break', 'Phone call', 'Wait, what happened?'])
    expect(sent(press('card', 'snacks'))).toEqual([{ cmd: 'signal', kind: 'reason', data: 'snacks' }])
    signal('Alex', 'reason', 'snacks')
    expect(film().card).toMatchObject({ title: 'Alex is getting snacks' })
    expect(film().card?.choices[0]?.on).toBe(true)
    expect(lines()).toEqual(['Alex is getting snacks'])
    expect(sent(press('card', 'carry_on'))).toEqual([{ cmd: 'play' }])
  })
  it('knows the reason even when it arrives before the pause', () => {
    watch('Mia')
    signal('Mia', 'reason', 'sofa')
    expect(film().card).toBeNull()
    pause('Mia')
    expect(film().card?.title).toBe('Mia went back to the sofa')
    play()
    pause('Mia')
    expect(film().card?.title).toBe('Mia paused for everyone')
  })
  it('"Wait, what happened?" takes everybody back 15 seconds, but only once', () => {
    watch('Mia')
    pause('Alex')
    expect(sent(press('card', 'what'))).toEqual([{ cmd: 'signal', kind: 'reason', data: 'what' }, { cmd: 'seek', position: 507 }])
    signal('Alex', 'reason', 'what')
    bridge({ event: 'jump', position: 507, by: 'Alex', me: true })
    bridge({ event: 'playback', paused: true, position: 507 })
    expect(film().card).toMatchObject({ title: 'Alex is confused', text: 'We went back a little. The film waits at 08:27.' })
    expect(sent(press('card', 'what'))).toEqual([{ cmd: 'signal', kind: 'reason', data: 'what' }])
    play()
    pause('Alex')
    expect(sent(press('card', 'what'))).toHaveLength(2)
  })
  it('and friends see the same, but not after an ordinary jump', () => {
    watch('Mia')
    pause('Mia')
    signal('Mia', 'reason', 'snacks')
    bridge({ event: 'jump', position: 507, by: 'Mia', me: false })
    expect(film().card?.text).toContain('stopped for everyone')
    signal('Mia', 'reason', 'what')
    bridge({ event: 'playback', paused: true, position: 507 })
    bridge({ event: 'jump', position: 492, by: 'Mia', me: false })
    bridge({ event: 'playback', paused: true, position: 492 })
    expect(film().card?.text).toBe('We went back a little. The film waits at 08:12.')
  })
  it('goes back to 0:00 at most', () => {
    watch('Mia')
    pause('Alex', 6)
    bridge({ event: 'playback', paused: true, position: 6 })
    expect(sent(press('card', 'what'))).toContainEqual({ cmd: 'seek', position: 0 })
  })
  it('ignores reasons from somebody else, and nonsense', () => {
    watch('Mia', 'Theo')
    pause('Mia')
    signal('Theo', 'reason', 'phone')
    signal('Mia', 'reason', 'nonsense')
    expect(film().card?.title).toBe('Mia paused for everyone')
    expect(sent(press('card', 'phone'))).toEqual([]) // I did not stop it
  })
  it('keeps the card when the film is a moment behind the server', () => {
    watch('Mia')
    bridge({ event: 'pause', paused: true, by: 'Mia', me: false, position: 522 })
    bridge({ event: 'playback', paused: false, position: 523 })
    bridge({ event: 'playback', paused: true, position: 522 })
    expect(film().card?.title).toBe('Mia paused for everyone')
  })
  it('shows no card before the film starts, and none at its end', () => {
    sit(user('Mia', { ready: true }))
    pause(null, 0)
    on({ type: 'press', button: 'ready' })
    count()
    expect(view(s).phase).toBe('film')
    expect(film().card).toBeNull()
    play('Alex', 0)
    pause('Mia', 1419.6)
    expect(film().card).toBeNull()
  })
  it('shows a card to somebody who joins while it is stopped', () => {
    sit(user('Mia', { ready: true }))
    signal('Mia', 'look', ['Mia', 3, 1, 'm'])
    pause('Mia')
    on({ type: 'press', button: 'join' })
    expect(film().card).toMatchObject({ title: 'The film is stopped', buttons: [{ id: 'carry_on' }] })
  })
})

describe('somebody loses the connection', () => {
  const lose = (name: string): void => {
    bridge({ event: 'user_gone', name, reason: 'lost' })
    bridge({ event: 'users', users: s.users.filter((u) => u.name !== name) })
    pause('Alex') // Syncplay stops the film, and one of us was the first
  }
  it('asks whether to wait, and tells when they are back', () => {
    watch('Mia', 'Theo')
    lose('Theo')
    expect(film().card).toMatchObject({ title: 'Theo lost connection', picture: 'cable', shrinks: false })
    expect(buttons()).toEqual(['Wait for Theo', 'Watch without Theo'])
    expect(film().people.map((p) => [p.plate, p.away])).toEqual([['Alex', false], ['Mia', false], ['Offline', true]])
    press('card', 'wait')
    expect(film().card).toMatchObject({ shrinks: true, buttons: [{ label: 'Waiting for Theo', off: true }, { label: 'Watch without Theo' }] })
    bridge({ event: 'users', users: [...s.users, user('Theo')] })
    signal('Theo', 'look', ['Theo', 2, 1, 'sTheo'])
    expect(film().card).toMatchObject({ title: 'Theo is back', buttons: [{ id: 'carry_on' }] })
    expect(sent()).not.toContainEqual({ cmd: 'play' })
    expect(lines()).toContain('Theo is back')
    play()
    expect(film().card).toBeNull()
    expect(film().people.map((p) => p.plate)).toEqual(['Alex', 'Mia', 'Theo'])
  })
  it('can go on without them. They stay grey until they are back', () => {
    watch('Mia', 'Theo')
    lose('Theo')
    expect(sent(press('card', 'without'))).toEqual([{ cmd: 'play' }])
    play()
    expect(film().card).toBeNull()
    expect(film().people.at(-1)).toEqual({ look: 2, wears: 0, plate: 'Offline', away: true })
    pause('Mia')
    expect(film().card?.title).toBe('Mia paused for everyone')
    play()
    bridge({ event: 'users', users: [...s.users, user('Theo')] })
    signal('Theo', 'look', ['Theo', 2, 1, 'sTheo'])
    expect(film().card).toBeNull()
    expect(film().people.at(-1)).toEqual({ look: 2, wears: 0, plate: 'Theo', away: false })
  })
  it('puts several people on one card', () => {
    watch('Mia', 'Theo')
    lose('Theo')
    lose('Mia')
    expect(film().card?.title).toBe('Theo and Mia lost connection')
  })
  it('does not call somebody lost who came back under a new name', () => {
    watch('Mia', 'Theo')
    bridge({ event: 'users', users: [...s.users, user('Theo_')] })
    signal('Theo_', 'look', ['Theo', 2, 1, 'sTheo'])
    expect(film().people.map((p) => p.plate)).toEqual(['Alex', 'Mia', 'Theo'])
    lose('Theo')
    expect(film().card).toMatchObject({ title: 'Theo is back', buttons: [{ id: 'carry_on' }] })
    expect(film().people.map((p) => p.plate)).toEqual(['Alex', 'Mia', 'Theo'])
  })
  it('knows two friends with the same name apart', () => {
    watch('Mia', 'Mia_')
    signal('Mia_', 'look', ['Mia', 2, 1, 'other'])
    lose('Mia_')
    expect(film().card?.title).toBe('Mia lost connection')
    expect(film().people.map((p) => p.plate)).toEqual(['Alex', 'Mia', 'Offline'])
  })
  it('says so when somebody leaves on purpose', () => {
    watch('Mia', 'Theo')
    bridge({ event: 'user_gone', name: 'Theo', reason: 'left' })
    pause('Mia')
    expect(film().card).toMatchObject({ title: 'Theo left the film', picture: null })
    expect(buttons()).toEqual(['Carry on together'])
  })
  it('tells me when it is my own connection', () => {
    watch('Mia')
    bridge({ event: 'connection', online: false })
    bridge({ event: 'playback', paused: true, position: 530 })
    expect(film()).toMatchObject({ online: false, card: { title: 'You lost connection', buttons: [] } })
    expect(sent(press('chat', 'hello?'))).toEqual([])
    expect(film().people[0]).toMatchObject({ plate: 'Offline', away: true })
    // back again, under another name, while the server still has the old one
    bridge({ event: 'connection', online: true })
    bridge({ event: 'users', users: [user('Alex', { me: false }), user('Alex_'), user('Mia')] })
    bridge({ event: 'pause', paused: true, by: 'Mia', me: false, position: 522 })
    expect(film().card?.title).toBe('You are back')
    expect(view(s).people.map((p) => p.id)).toEqual(['Alex_', 'Mia'])
    play('Mia')
    expect(film().card).toBeNull()
    bridge({ event: 'user_gone', name: 'Alex', reason: 'lost' })
    pause('Mia')
    expect(film().card?.title).toBe('You are back')
  })
})

describe('back to the sofa', () => {
  it('stops the film for everybody and tells them', () => {
    watch('Mia')
    expect(sent(press('back')).slice(0, 2)).toEqual([{ cmd: 'signal', kind: 'reason', data: 'sofa' }, { cmd: 'pause' }])
    expect(sent()).toContainEqual({ cmd: 'window', visible: false })
    expect(view(s)).toMatchObject({ phase: 'waiting', button: { action: 'join' } })
  })
  it('does not stop it twice', () => {
    watch('Mia')
    pause('Mia')
    expect(sent(press('back'))).not.toContainEqual({ cmd: 'pause' })
  })
})

describe('chat and reactions', () => {
  it('shows the last four lines, each with its own colour', () => {
    watch('Mia')
    for (const text of ['1', '2', '3', '4']) bridge({ event: 'chat', from: 'Mia', me: false, text })
    bridge({ event: 'chat', from: 'Alex', me: true, text: '5' })
    expect(lines()).toEqual(['Mia 2', 'Mia 3', 'Mia 4', 'Alex 5'])
    expect(new Set(film().chat.map((l) => l.n)).size).toBe(4)
    expect(new Set(film().chat.map((l) => l.ink)).size).toBe(2)
  })
  it('welcomes who comes late, but not those who start together', () => {
    watch('Mia')
    expect(lines()).toEqual([])
    bridge({ event: 'users', users: [...s.users, user('Theo', { ready: false })] })
    signal('Theo', 'look', ['Theo', 2, 0, 't'])
    expect(lines()).toEqual([])
    signal('Theo', 'look', ['Theo', 2, 1, 't'])
    expect(lines()).toEqual(['Theo is here'])
  })
  it('makes one line out of many jumps', () => {
    watch('Mia')
    for (const position of [100, 110, 120]) bridge({ event: 'jump', position, by: 'Mia', me: false })
    bridge({ event: 'jump', position: 60, by: 'Alex', me: true })
    expect(lines()).toEqual(['Mia jumped to 02:00', 'Alex jumped to 01:00'])
  })
  it('passes on what somebody writes and sends', () => {
    watch('Mia')
    expect(sent(press('chat', '  hello  '))).toEqual([{ cmd: 'chat', text: 'hello' }])
    expect(sent(press('chat', '   '))).toEqual([])
    expect(sent(press('react', 5))).toEqual([{ cmd: 'signal', kind: 'react', data: 5 }])
    signal('Mia', 'react', 5)
    expect(film().pop).toMatchObject({ kind: 5, who: 'Mia' })
    const { n } = film().pop ?? { n: 0 }
    signal('Mia', 'react', 5)
    expect(film().pop?.n).toBeGreaterThan(n)
    for (const odd of [0, 6, 1.5, 'heart', null]) signal('Mia', 'react', odd)
    expect(film().pop?.kind).toBe(5)
  })
})

describe('where we stopped', () => {
  const place = (): number | null | undefined => s.mine?.place
  const arrive = (at: number | null, position: number, ...others: BridgeUser[]): Effect[] => {
    s = emptyRoom(profile)
    on({ type: 'seat', profile, mine: { ...video(), place: at } })
    bridge({ event: 'connection', online: true })
    bridge({ event: 'users', users: [user('Alex'), ...others] })
    bridge({ event: 'pause', paused: true, by: null, me: false, position })
    return bridge({ event: 'player_ready' })
  }
  it('remembers it while watching, but not at the very beginning or during the credits', () => {
    watch('Mia')
    expect(place()).toBe(522)
    expect(did('rememberPlace', bridge({ event: 'playback', paused: false, position: 524 }))).toBe(false)
    expect(did('rememberPlace', bridge({ event: 'playback', paused: false, position: 528 }))).toBe(true)
    expect(place()).toBe(528)
    bridge({ event: 'playback', paused: false, position: 1400 })
    expect(place()).toBeNull()
    bridge({ event: 'playback', paused: false, position: 4 })
    expect(place()).toBeNull()
    bridge({ event: 'playback', paused: false, position: 6 })
    expect(place()).toBe(6)
  })
  it('forgets it at the end', () => {
    watch('Mia')
    expect(did('rememberPlace', bridge({ event: 'ended' }))).toBe(true)
    expect(place()).toBeNull()
  })
  it('takes an empty room there, once, and lets people start over', () => {
    expect(sent(arrive(522, 0))).toEqual([{ cmd: 'seek', position: 522 }])
    expect(view(s)).toMatchObject({ subtitle: 'Episode 4, carries on from 08:42', canStartOver: true })
    expect(sent(on({ type: 'startOver' }))).toEqual([{ cmd: 'seek', position: 0 }])
    bridge({ event: 'playback', paused: true, position: 0 })
    expect(view(s)).toMatchObject({ canStartOver: false })
    expect(sent(bridge({ event: 'users', users: [user('Alex'), user('Mia')] }))).not.toContainEqual({ cmd: 'seek', position: 522 })
  })
  it('follows the room when somebody has this film open already', () => {
    expect(sent(arrive(522, 0, user('Mia')))).toEqual([{ cmd: 'signal', kind: 'place', data: 522 }]) // only a question
    expect(sent(arrive(522, 700, user('Mia', { file: null })))).toEqual([])
    expect(sent(arrive(null, 0))).toEqual([])
    expect(sent(arrive(522, 0, user('Mia', { file: null })))).toEqual([{ cmd: 'seek', position: 522 }])
  })
  it('does the same for the next episode', () => {
    sit(user('Mia'))
    bridge({ event: 'pause', paused: true, by: null, me: false, position: 0 })
    on({ type: 'video', mine: { ...video('Harbour of Paper Birds - 05.mkv'), place: 300 } })
    expect(effects).toContainEqual({ do: 'load', fromStart: true })
    expect(sent(bridge({ event: 'player_ready' }))).toEqual([{ cmd: 'seek', position: 300 }])
    // Mia has it at 05:00 already. I must not send her back to the beginning.
    sit(user('Mia', { file: { name: 'Harbour of Paper Birds - 05.mkv', duration: 1420 } }))
    on({ type: 'video', mine: video('Harbour of Paper Birds - 05.mkv') })
    expect(effects).toContainEqual({ do: 'load', fromStart: false })
  })
})

describe('languages', () => {
  it('remembers the last choice, and refuses nonsense', () => {
    watch('Mia')
    expect(did('rememberLanguages', press('language', { kind: 'audio', lang: 'ja', title: null }))).toBe(true)
    press('language', { kind: 'sub', lang: 'de', title: 'Full' })
    expect(film().languages).toMatchObject({ audio: { lang: 'ja', title: null }, sub: { lang: 'de', title: 'Full' } })
    press('language', { kind: 'sub', off: true })
    on({ type: 'leave' })
    expect(s.languages).toEqual({ audio: { lang: 'ja', title: null }, sub: { off: true } })
    for (const odd of [null, 'de', { kind: 'sub' }, { kind: 'video', lang: 'de' }]) expect(did('rememberLanguages', press('language', odd))).toBe(false)
  })
})
