/** The living sofa: who moves how, what they wear, and that everybody sees the same room. */
import { beforeEach, describe, expect, it } from 'vitest'
import { filmView } from '../../src/main/film-view.ts'
import type { BridgeCommand, BridgeEvent, BridgeUser } from '../../src/main/protocol.ts'
import { emptyRoom, MOOD_TIME, step, view, type Effect, type Input, type MyVideo, type RoomState } from '../../src/main/room.ts'
import type { Person, Profile } from '../../src/shared/types.ts'

const FILE = 'Harbour of Paper Birds - 04.mkv'
const mine: MyVideo = { fileName: FILE, path: `C:/films/${FILE}`, duration: 1420, place: null, next: null, video: () => ({ title: 'Harbour of Paper Birds', episode: 'Episode 4', details: '' }) }
const user = (name: string, me: boolean, ready = false): BridgeUser => ({ name, shown: name.replace(/_+$/, ''), me, ready, file: { name: FILE, duration: 1420 }, sameFile: true })

/** One person's app, without windows and without a bridge. */
class App {
  state: RoomState
  effects: Effect[] = []
  constructor(profile: Partial<Profile> = {}, session = 'a') {
    const all = { name: 'Alex', room: 'cozy-otter-7k3f9', solo: false, look: 0, wears: 0, theme: 0, light: false, language: null, ...profile }
    this.state = { ...emptyRoom(all), session }
    this.on({ type: 'seat', profile: all, mine })
  }
  on(input: Input): BridgeCommand[] {
    ;[this.state, this.effects] = step(this.state, input)
    return this.effects.flatMap((e) => (e.do === 'send' ? [e.command] : []))
  }
  bridge(event: BridgeEvent): BridgeCommand[] {
    return this.on({ type: 'bridge', event })
  }
  /** sits, with a loaded film. The server has told everything */
  sit(...friends: string[]): this {
    this.bridge({ event: 'connection', online: true })
    this.users(...friends)
    this.bridge({ event: 'pause', paused: true, by: null, me: false, position: 0 })
    this.bridge({ event: 'player_ready' })
    return this
  }
  users(...friends: (string | BridgeUser)[]): BridgeCommand[] {
    return this.bridge({ event: 'users', users: [user('Alex', true), ...friends.map((f) => (typeof f === 'string' ? user(f, false) : f))] })
  }
  signal(from: string, kind: string, data: unknown): BridgeCommand[] {
    return this.bridge({ event: 'signal', from, me: from === 'Alex', kind, data })
  }
  /** what the timer of the last mood does */
  calm(): void {
    const calm = this.effects.find((e) => e.do === 'calm')
    if (calm?.do === 'calm') this.on({ type: 'calm', n: calm.n })
  }
  person(name: string): Person {
    const found = view(this.state).people.find((p) => p.name === name)
    if (!found) throw new Error(`${name} is not on the sofa`)
    return found
  }
}

let app: App
beforeEach(() => {
  app = new App().sit()
  const wave = app.state.moods['']
  if (wave) app.on({ type: 'calm', n: wave.n })
})

describe('waving', () => {
  it('waves when I sit down, and then sits still', () => {
    app = new App()
    app.bridge({ event: 'connection', online: true })
    expect(app.effects).toContainEqual({ do: 'calm', n: expect.any(Number), ms: MOOD_TIME })
    expect(app.person('Alex')).toMatchObject({ pose: 'wave', status: 'Looking for the file' })
    app.calm()
    expect(app.person('Alex').pose).toBe('sit')
  })
  it('lets a newcomer wave, and only for a moment', () => {
    app.users('Mia')
    expect(app.person('Mia')).toMatchObject({ pose: 'wave', status: 'Just joined' })
    app.calm()
    expect(app.person('Mia')).toMatchObject({ pose: 'sit', status: 'Not ready yet' })
  })
  it('says what is wrong with their file even while they wave', () => {
    app.users({ ...user('Mia', false), sameFile: false, file: { name: 'Harbour of Paper Birds - 05.mkv', duration: 1420 } })
    expect(app.person('Mia')).toMatchObject({ pose: 'wave', status: 'Has episode 5' })
  })
  it('does not wave for people who were here before me', () => {
    app = new App()
    app.bridge({ event: 'connection', online: true })
    app.users()
    app.users('Mia') // the server's list grows in steps
    app.users('Mia', 'Theo')
    expect(['Mia', 'Theo'].map((name) => app.person(name).pose)).toEqual(['sit', 'sit'])
  })
  it('does not wave for somebody whose connection was gone for a moment', () => {
    app.users('Theo')
    app.calm()
    app.signal('Theo', 'look', ['Theo', 2, 0, 't'])
    app.users('Theo', 'Theo_') // the server has not noticed yet that the first one is nobody
    app.signal('Theo_', 'look', ['Theo', 2, 0, 't'])
    expect(app.person('Theo')).toMatchObject({ pose: 'sit', status: 'Not ready yet' })
    app.bridge({ event: 'user_gone', name: 'Theo', reason: 'lost' })
    app.signal('Theo__', 'look', ['Theo', 2, 0, 't']) // the introduction can be faster than the list
    app.users('Theo_', 'Theo__')
    expect(app.person('Theo').pose).toBe('sit')
  })
})

describe('reacting on the sofa', () => {
  it('sends my reaction and moves when it comes back from the server', () => {
    expect(app.on({ type: 'react', kind: 3 })).toEqual([{ cmd: 'signal', kind: 'react', data: 3 }])
    expect(app.person('Alex').pose).toBe('sit')
    app.signal('Alex', 'react', 3)
    expect(app.person('Alex').pose).toBe('wow')
    app.calm()
    expect(app.person('Alex')).toMatchObject({ pose: 'sit', beat: 0 })
  })
  it('knows all five, and nothing else', () => {
    app.users('Mia')
    app.calm()
    const poses = [1, 2, 3, 4, 5].map((kind) => {
      app.signal('Mia', 'react', kind)
      return app.person('Mia').pose
    })
    expect(poses).toEqual(['heart', 'laugh', 'wow', 'cry', 'corn'])
    app.calm()
    for (const odd of [0, 6, 1.5, -1, '3', null]) app.signal('Mia', 'react', odd)
    expect(app.person('Mia').pose).toBe('sit')
    for (const kind of [0, 6, 2.5, Number.NaN]) expect(app.on({ type: 'react', kind })).toEqual([])
  })
  it('starts again when somebody reacts twice, and the first end does not stop the second one', () => {
    app.signal('Alex', 'react', 1)
    const first = app.person('Alex').beat
    app.signal('Alex', 'react', 1)
    expect(app.person('Alex').beat).not.toBe(first)
    app.on({ type: 'calm', n: first })
    expect(app.person('Alex').pose).toBe('heart')
  })
  it('lets several people react at once', () => {
    app.users('Mia')
    app.calm()
    app.signal('Mia', 'react', 2)
    const mia = app.person('Mia').beat
    app.signal('Alex', 'react', 4)
    expect([app.person('Alex').pose, app.person('Mia').pose]).toEqual(['cry', 'laugh'])
    app.on({ type: 'calm', n: mia })
    expect([app.person('Alex').pose, app.person('Mia').pose]).toEqual(['cry', 'sit'])
  })
  it('does nothing without a connection', () => {
    expect(view(app.state).canReact).toBe(true)
    app.bridge({ event: 'connection', online: false })
    expect(view(app.state).canReact).toBe(false)
    expect(app.on({ type: 'react', kind: 1 })).toEqual([])
  })
  it('on top of the film it is the old reaction, and behind it nobody moves', () => {
    app.users(user('Mia', false, true))
    app.signal('Mia', 'react', 1)
    app.on({ type: 'press', button: 'ready' })
    app.signal('Alex', 'count', null)
    for (let i = 0; i < 3; i++) app.on({ type: 'countdown' })
    expect(view(app.state).phase).toBe('film')
    app.signal('Mia', 'react', 5)
    expect(app.state.pop).toMatchObject({ kind: 5, who: 'Mia' })
    expect(view(app.state).people.map((p) => p.pose)).toEqual(['sit', 'sit'])
    expect(app.on({ type: 'react', kind: 1 })).toEqual([])
  })
})

describe('eating and sleeping', () => {
  it('eats popcorn when ready', () => {
    app.users(user('Mia', false, true))
    app.calm()
    expect(app.person('Mia').pose).toBe('eat')
    app.on({ type: 'press', button: 'ready' })
    expect(app.person('Alex')).toMatchObject({ pose: 'eat', status: 'Ready' })
  })
  it('falls asleep, tells the others, and wakes up', () => {
    expect(app.on({ type: 'asleep', asleep: false })).toEqual([])
    expect(app.on({ type: 'asleep', asleep: true })).toMatchObject([{ kind: 'look', data: ['Alex', 0, 0, 'a', '', 0, 1, 0, 1, 'a'] }])
    expect(app.person('Alex')).toMatchObject({ pose: 'sleep', status: 'Asleep', tone: 'plain' })
    expect(app.on({ type: 'asleep', asleep: true })).toEqual([])
    expect(app.on({ type: 'asleep', asleep: false })).toHaveLength(1)
    expect(app.person('Alex')).toMatchObject({ pose: 'sit', status: 'Not ready yet' })
  })
  it('shows friends who sleep. Who is ready stays ready', () => {
    app.users(user('Mia', false, true), 'Theo')
    app.signal('Mia', 'look', ['Mia', 3, 0, 'm', '0.2.0', 0, 1, 0, 0, 'm'])
    app.signal('Theo', 'look', ['Theo', 2, 0, 't', '0.2.0', 0, 1, 0, 0, 't'])
    for (const n of Object.values(app.state.moods).map((m) => m.n)) app.on({ type: 'calm', n })
    expect(app.person('Mia')).toMatchObject({ pose: 'sleep', status: 'Ready' })
    expect(app.person('Theo')).toMatchObject({ pose: 'sleep', status: 'Asleep' })
    app.signal('Theo', 'react', 1) // moves in their sleep
    expect(app.person('Theo').pose).toBe('heart')
  })
  it('nobody sleeps during the film', () => {
    app.on({ type: 'press', button: 'ready' })
    app.on({ type: 'asleep', asleep: true })
    app.signal('Alex', 'count', null)
    for (let i = 0; i < 3; i++) app.on({ type: 'countdown' })
    expect(app.state.asleep).toBe(false)
    expect(app.on({ type: 'asleep', asleep: true })).toEqual([])
  })
})

describe('what people wear', () => {
  it('tells the others, on the sofa and on top of the film', () => {
    app = new App({ wears: 2, look: 3 })
    expect(app.bridge({ event: 'connection', online: true })).toMatchObject([{ data: ['Alex', 3, 0, 'a', '', 2, 0, 0, 0, 'a'] }])
    app.users('Mia')
    app.signal('Mia', 'look', ['Mia', 1, 1, 'm', '0.2.0', 3, 0, 0, 0, 'm'])
    expect([app.person('Alex').wears, app.person('Mia').wears]).toEqual([2, 3])
    app.state = { ...app.state, phase: 'film' }
    const people = (): unknown => filmView(app.state, { home: [], names: {}, quiet: false }).people.map((p) => [p.wears, p.away])
    expect(people()).toEqual([[2, false], [3, false]])
    app.bridge({ event: 'user_gone', name: 'Mia', reason: 'lost' })
    app.users()
    expect(people()).toEqual([[2, false], [3, true]])
  })
  it('shows friends with 0.1.0 as they always were', () => {
    app.users('Mia')
    app.calm()
    app.signal('Mia', 'look', ['Mia', 1, 0, 'm'])
    expect(app.person('Mia')).toMatchObject({ look: 1, wears: 0, pose: 'sit' })
    expect(view(app.state).theme).toBe(0)
  })
  it('survives nonsense', () => {
    app.users('Mia')
    app.calm()
    for (const more of [[9, 7, 99, 99, 'x'], ['2', '1', '3', '9', 'x'], [1.5, true, 2, 2.5, 'x'], [-1, null, -1, 5, 'x'], [null, null, 3, 5, null], [0, 0, 3, 1e9, 'x']]) {
      app.signal('Mia', 'look', ['Mia', 1, 0, 'm', '0.2.0', ...more])
      expect(app.person('Mia')).toMatchObject({ wears: 0, pose: 'sit' })
      expect(view(app.state).theme).toBe(0)
    }
  })
})

describe('the room', () => {
  it('changes for everyone, is remembered, and can be picked only once', () => {
    const sent = app.on({ type: 'theme', theme: 3 })
    expect(sent).toMatchObject([{ kind: 'look', data: ['Alex', 0, 0, 'a', '', 0, 0, 3, 2, 'a'] }])
    expect(app.effects).toContainEqual({ do: 'rememberProfile' })
    expect(app.state.profile.theme).toBe(3)
    expect(view(app.state).theme).toBe(3)
    for (const theme of [3, 4, -1, 1.5]) expect(app.on({ type: 'theme', theme })).toEqual([])
  })
  it("follows a friend, but does not take over their taste for next time", () => {
    app.users('Mia')
    app.signal('Mia', 'look', ['Mia', 1, 0, 'm', '0.2.0', 0, 0, 2, 2, 'm'])
    expect(view(app.state).theme).toBe(2)
    expect(app.state.profile.theme).toBe(0)
    app.on({ type: 'leave' })
    expect(view(app.state).theme).toBe(0)
  })
  it('changes without a connection too, and tells later', () => {
    app.bridge({ event: 'connection', online: false })
    expect(app.on({ type: 'theme', theme: 1 })).toEqual([])
    expect(view(app.state).theme).toBe(1)
    expect(app.bridge({ event: 'connection', online: true })).toMatchObject([{ data: ['Alex', 0, 0, 'a', '', 0, 0, 1, 2, 'a'] }])
  })

  /** Apps that hear each other's introductions, in the order of the server, but maybe much later. */
  class House {
    apps = new Map<string, App>()
    waiting: { from: string; to: string; data: unknown }[] = []
    tell(from: string, commands: BridgeCommand[]): void {
      for (const c of commands) if (c.cmd === 'signal' && c.kind === 'look') for (const to of this.apps.keys()) if (to !== from) this.waiting.push({ from, to, data: c.data })
    }
    join(name: string, theme: number, session: string): void {
      const newApp = new App({ name, theme }, session)
      this.apps.set(name, newApp)
      this.tell(name, newApp.bridge({ event: 'connection', online: true }))
      for (const [who, a] of this.apps) this.tell(who, a.bridge({ event: 'users', users: [...this.apps.keys()].map((n) => user(n, n === who)) }))
      newApp.bridge({ event: 'pause', paused: true, by: null, me: false, position: 0 })
      this.tell(name, newApp.bridge({ event: 'player_ready' }))
    }
    pick(name: string, theme: number): void {
      const a = this.apps.get(name)
      if (a) this.tell(name, a.on({ type: 'theme', theme }))
    }
    /** delivers some of what is on its way. Each app gets its messages in order, but not at the same time as the others */
    deliver(random: () => number, all = true): void {
      while (this.waiting.length > 0 && (all || random() < 0.7)) {
        const to = this.waiting[Math.floor(random() * this.waiting.length)]?.to
        const i = this.waiting.findIndex((m) => m.to === to)
        const [m] = this.waiting.splice(i, 1)
        if (m) this.tell(m.to, this.apps.get(m.to)?.bridge({ event: 'signal', from: m.from, me: false, kind: 'look', data: m.data }) ?? [])
      }
    }
    get themes(): number[] {
      return [...this.apps.values()].map((a) => view(a.state).theme)
    }
  }

  it('a newcomer finds the room as it is, whatever they had chosen themselves', () => {
    for (const [first, second] of [['a', 'z'], ['z', 'a']] as const) {
      const house = new House()
      house.join('Alex', 1, first)
      house.join('Mia', 3, second)
      house.deliver(Math.random)
      expect(house.themes).toEqual([1, 1])
      house.pick('Mia', 2)
      house.deliver(Math.random)
      house.join('Theo', 0, 'm')
      house.deliver(Math.random)
      expect(house.themes).toEqual([2, 2, 2])
    }
  })
  it('two people choose at the same moment: everybody ends up in the same room', () => {
    const house = new House()
    house.join('Alex', 0, 'a')
    house.join('Mia', 0, 'm')
    house.deliver(Math.random)
    house.pick('Alex', 1)
    house.pick('Mia', 2)
    expect(house.themes).toEqual([1, 2])
    house.deliver(Math.random)
    expect(house.themes).toEqual([2, 2])
  })
  it('and also with a lot going on', () => {
    let seed = 7
    const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let round = 0; round < 300; round++) {
      const house = new House()
      const names = ['Alex', 'Mia', 'Theo', 'Jonas', 'Nora']
      for (const name of names) {
        house.join(name, Math.floor(random() * 4), random().toString(36).slice(2, 7))
        house.deliver(random, random() < 0.5)
        for (let i = 0; i < 3; i++) if (random() < 0.5) house.pick(names[Math.floor(random() * 5)] ?? '', Math.floor(random() * 4))
        house.deliver(random, random() < 0.5)
      }
      house.deliver(random)
      expect(new Set(house.themes).size, `round ${round}: ${house.themes.join()}`).toBe(1)
    }
  })
})

it('help for a slow computer reaches my film and my next evening, and nobody else', () => {
  const setup = { home: [], names: {}, quiet: false }
  expect(filmView(app.state, setup)).toMatchObject({ light: false, quiet: false })
  expect(app.on({ type: 'light', on: false })).toEqual([])
  expect(app.effects).toEqual([])
  expect(app.on({ type: 'light', on: true })).toEqual([]) // no message to the others
  expect(app.effects).toEqual([{ do: 'rememberProfile' }])
  expect(filmView(app.state, setup)).toMatchObject({ light: true, quiet: true })
  app.on({ type: 'leave' })
  expect(app.state.profile.light).toBe(true)
  // Who only asked the computer for less movement keeps the best picture
  app.on({ type: 'light', on: false })
  expect(filmView(app.state, { ...setup, quiet: true })).toMatchObject({ light: false, quiet: true })
})

it('an introduction fits into one chat message, even the longest', () => {
  app = new App({ name: 'Ünïcödé "Näme"'.slice(0, 14), look: 4, wears: 3, theme: 3 }, 'zzzzz')
  app.state = { ...app.state, version: '100.100.100', asleep: true, decor: { theme: 3, turn: 9999, by: 'zzzzz' } }
  const [look] = app.bridge({ event: 'connection', online: true })
  if (look?.cmd !== 'signal') throw new Error('no introduction')
  expect(`~sofa:${JSON.stringify([look.kind, look.data])}`.length).toBeLessThan(150)
})
