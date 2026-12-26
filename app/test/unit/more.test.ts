/** "One more?": several apps in one room, with a server that gives everybody the same messages in the same order. */
import { describe, expect, it } from 'vitest'
import type { BridgeCommand, BridgeEvent, BridgeUser } from '../../src/main/protocol.ts'
import { emptyRoom, step, view, type Effect, type Input, type MyVideo, type RoomState } from '../../src/main/room.ts'
import { WISHES, type More, type Wish } from '../../src/shared/types.ts'

const LENGTH = 1420
const ENOUGH = 'Enough for today. Good night!'
const file = (episode: number | null): string => (episode === null ? 'The Lighthouse (2019).mkv' : `Paper Birds - 0${episode}.mkv`)
const video = (episode: number | null, next: string | null): MyVideo => ({
  fileName: file(episode), path: `C:/films/${file(episode)}`, duration: LENGTH, place: null, next, video: () => ({ title: 'Paper Birds', episode: '', details: '' }),
})

interface Seat {
  state: RoomState
  /** has the episode after this one */
  has: boolean
  user: BridgeUser
  /** on its way to this app */
  inbox: Input[]
  /** what this app is doing itself, such as opening a file */
  busy: Input[]
  /** an app from before "One more?" */
  old: boolean
  /** what this app understood when everybody had answered */
  result: string | null
}

class House {
  seats = new Map<string, Seat>()
  paused = true
  position = 0
  random: () => number
  constructor(random: () => number = Math.random) {
    this.random = random
  }

  join(name: string, { has = true, old = false, episode = 4 as number | null } = {}): void {
    const profile = { name, room: 'friday', look: 0, wears: 0, theme: 0, light: false, language: null }
    const seat: Seat = {
      state: { ...emptyRoom(profile), session: `s${name}` }, has, old, inbox: [], busy: [], result: null,
      user: { name, me: false, ready: false, file: { name: file(episode), duration: LENGTH }, sameFile: true },
    }
    this.seats.set(name, seat)
    const mine = video(episode, null)
    this.does(name, { type: 'seat', profile, mine })
    seat.inbox.push({ type: 'bridge', event: { event: 'connection', online: true } })
    this.users()
    seat.inbox.push(...[{ event: 'pause', paused: this.paused, by: null, me: false, position: this.position } as const, { event: 'player_ready' } as const].map((event) => ({ type: 'bridge', event }) as const))
  }
  users(): void {
    for (const [name, { inbox }] of this.seats) {
      inbox.push({ type: 'bridge', event: { event: 'users', users: [...this.seats.values()].map(({ user }) => ({ ...user, me: user.name === name })) } })
    }
  }
  all(event: BridgeEvent): void {
    for (const { inbox } of this.seats.values()) inbox.push({ type: 'bridge', event })
  }

  does(name: string, input: Input): void {
    const seat = this.seats.get(name)
    if (!seat) return
    const [next, effects] = step(seat.state, input)
    if (next.later && !seat.state.later) seat.result = next.later()
    if (seat.state.round && next.note?.() === ENOUGH) seat.result = ENOUGH
    seat.state = next
    for (const e of effects) this.#carryOut(name, seat, e)
  }
  #carryOut(name: string, seat: Seat, e: Effect): void {
    if (e.do === 'send') this.#hears(name, seat, e.command)
    if (e.do === 'lookForNext') seat.busy.push({ type: 'next', of: seat.state.mine?.path ?? '', next: seat.has ? `C:/films/${file(5)}` : null })
    if (e.do === 'openNext') seat.busy.push({ type: 'video', mine: video(5, null) })
    if (e.do === 'load') {
      seat.busy.push({ type: 'bridge', event: { event: 'player_ready' } })
      seat.user = { ...seat.user, file: { name: seat.state.mine?.fileName ?? '', duration: LENGTH } }
      if (e.fromStart) this.#hears(name, seat, { cmd: 'seek', position: 0 })
      this.users()
    }
  }
  #hears(name: string, seat: Seat, c: BridgeCommand): void {
    if (c.cmd === 'signal') {
      const data = seat.old && c.kind === 'look' ? (c.data as unknown[]).slice(0, 10) : c.data
      if (seat.old && c.kind === 'vote') return
      for (const [to, { inbox }] of this.seats) inbox.push({ type: 'bridge', event: { event: 'signal', from: name, me: to === name, kind: c.kind, data } })
    }
    if (c.cmd === 'ready') {
      seat.user = { ...seat.user, ready: c.value }
      this.users()
    }
    if (c.cmd === 'seek' || c.cmd === 'pause' || c.cmd === 'play') {
      if (c.cmd === 'seek') this.position = c.position
      else {
        this.paused = c.cmd === 'pause'
        for (const [to, { inbox }] of this.seats) inbox.push({ type: 'bridge', event: { event: 'pause', paused: this.paused, by: name, me: to === name, position: this.position } })
      }
      this.all({ event: 'playback', paused: this.paused, position: this.position })
    }
  }

  /** Each app gets its messages in order, but some much later than others. */
  settle(all = true): void {
    for (;;) {
      const waiting = [...this.seats].filter(([, s]) => s.inbox.length + s.busy.length > 0)
      if (waiting.length === 0 || (!all && this.random() < 0.15)) return
      const [name, seat] = waiting[Math.floor(this.random() * waiting.length)] as [string, Seat]
      const from = seat.busy.length > 0 && (seat.inbox.length === 0 || this.random() < 0.4) ? seat.busy : seat.inbox
      const input = from.shift()
      if (input) this.does(name, input)
    }
  }
  watch(): this {
    this.settle()
    for (const name of this.seats.keys()) this.does(name, { type: 'press', button: 'ready' })
    this.settle()
    const [first = ''] = this.seats.keys()
    this.does(first, { type: 'press', button: 'start' })
    this.settle()
    for (let i = 0; i < 3; i++) for (const name of this.seats.keys()) this.does(name, { type: 'countdown' })
    this.settle()
    this.position = LENGTH - 60
    this.all({ event: 'playback', paused: false, position: this.position })
    this.settle()
    for (const { state } of this.seats.values()) expect(state.phase).toBe('film')
    return this
  }
  end(who = [...this.seats.keys()][0] ?? ''): this {
    this.position = LENGTH
    this.paused = true
    this.all({ event: 'pause', paused: true, by: who, me: false, position: LENGTH })
    this.all({ event: 'playback', paused: true, position: LENGTH })
    this.seats.get(who)?.inbox.push({ type: 'bridge', event: { event: 'ended' } })
    return this
  }
  gone(name: string, reason: 'left' | 'lost'): void {
    this.seats.delete(name)
    this.all({ event: 'user_gone', name, reason })
    this.users()
  }
  card(name: string): More | null {
    const seat = this.seats.get(name)
    return seat ? view(seat.state).more : null
  }
  note = (name: string): string | null => view(this.state(name)).note
  state(name: string): RoomState {
    const seat = this.seats.get(name)
    if (!seat) throw new Error(`${name} is not here`)
    return seat.state
  }
  picks(name: string, wish: Wish): void {
    this.does(name, { type: 'wish', wish })
    this.settle()
  }
  film = (name: string): string => this.state(name).mine?.fileName ?? ''
}

const evening = (...people: [string, Parameters<House['join']>[1]?][]): House => {
  const house = new House()
  for (const [name, more] of people) house.join(name, more)
  house.watch().end()
  house.settle()
  return house
}

describe('one more?', () => {
  it('asks everybody at the end, and says who does not have the next one', () => {
    const house = evening(['Alex'], ['Mia'], ['Theo', { has: false }])
    expect(house.card('Alex')).toEqual({
      title: 'One more?', text: "Episode 5 is ready. Theo doesn't have it yet.", hint: 'Nobody sees what you pick.', find: false, enabled: true,
      answers: [{ wish: 'more', label: 'One more', on: false }, { wish: 'break', label: 'Short break', on: false }, { wish: 'enough', label: 'Enough for today', on: false }],
    })
    expect(house.card('Theo')).toMatchObject({ text: 'Episode 5 is not in your folder.', find: true })
  })
  it('opens the next one for everybody once all want it, and they are ready', () => {
    const house = evening(['Alex'], ['Mia'])
    house.picks('Alex', 'more')
    expect(house.card('Alex')).toMatchObject({ hint: 'Waiting for the others. You can still change your mind.' })
    expect(house.card('Alex')?.answers.map((a) => a.on)).toEqual([true, false, false])
    expect(house.film('Alex')).toBe(file(4))
    house.picks('Mia', 'more')
    for (const name of ['Alex', 'Mia']) {
      expect(house.film(name)).toBe(file(5))
      expect(house.card(name)).toBeNull()
      expect(view(house.state(name))).toMatchObject({ note: 'One more! Now comes episode 5.', button: { action: 'start', enabled: true } })
      expect(view(house.state(name)).people.map((p) => p.status)).toEqual(['Ready', 'Ready'])
    }
    expect(house.paused).toBe(true) // somebody still has to press start
  })
  it('takes a break when one person wants that, and nobody is ready by themselves', () => {
    const house = evening(['Alex'], ['Mia'], ['Theo'])
    house.picks('Theo', 'more')
    house.picks('Alex', 'break')
    house.picks('Mia', 'more')
    for (const name of ['Alex', 'Mia', 'Theo']) {
      expect(house.film(name)).toBe(file(5))
      expect(view(house.state(name))).toMatchObject({ note: 'Short break! Press "I am ready" when you are back.', button: { action: 'ready' } })
    }
  })
  it('stops when one person has had enough', () => {
    const house = evening(['Alex'], ['Mia'], ['Theo'])
    house.picks('Alex', 'enough')
    house.picks('Mia', 'more')
    house.picks('Theo', 'break')
    for (const name of ['Alex', 'Mia', 'Theo']) {
      expect(house.film(name)).toBe(file(4))
      expect(house.note(name)).toBe('Enough for today. Good night!')
      expect(house.card(name)).toBeNull()
    }
  })
  it('never shows what somebody else picked', () => {
    const house = evening(['Alex'], ['Mia'], ['Theo'])
    const before = JSON.stringify(view(house.state('Mia')))
    house.picks('Alex', 'enough')
    expect(JSON.stringify(view(house.state('Mia')))).toBe(before)
  })
  it('lets people change their mind until the last one has answered', () => {
    const house = evening(['Alex'], ['Mia'])
    house.picks('Alex', 'enough')
    house.picks('Alex', 'more')
    house.picks('Mia', 'more')
    expect(house.film('Alex')).toBe(file(5))
    house.picks('Alex', 'enough') // too late
    expect(house.film('Alex')).toBe(file(5))
  })
  it('works alone too', () => {
    const house = evening(['Alex'])
    expect(house.card('Alex')).toMatchObject({ text: 'Episode 5 is ready.', hint: '' })
    house.picks('Alex', 'more')
    expect(view(house.state('Alex'))).toMatchObject({ button: { action: 'start', enabled: true } })
  })
  it('does not ask after a film, after the last episode, or when nobody has more', () => {
    for (const people of [[['Alex', { episode: null }]], [['Alex', { has: false }]], [['Alex', { has: false }], ['Mia', { has: false }]]] as const) {
      const house = evening(...people.map(([name, more]) => [name, more] as [string, typeof more]))
      expect(house.card('Alex')).toBeNull()
      expect(view(house.state('Alex'))).toMatchObject({ note: 'That was it! What is next?', button: { action: 'ready' } })
    }
  })
  it('does not wait for friends with an older Sofa', () => {
    const house = evening(['Alex'], ['Mia'], ['Theo', { old: true }])
    house.picks('Alex', 'more')
    house.picks('Mia', 'more')
    expect(house.film('Alex')).toBe(file(5))
    expect(view(house.state('Alex')).people.find((p) => p.name === 'Theo')?.status).toBe('Not ready yet')
  })
  it('does not wait for somebody who sleeps, but what they picked before still counts', () => {
    const house = evening(['Alex'], ['Mia'])
    house.does('Mia', { type: 'asleep', asleep: true })
    house.settle()
    house.picks('Alex', 'more')
    for (const name of ['Alex', 'Mia']) expect(house.film(name)).toBe(file(5))
    expect(view(house.state('Alex')).people.map((p) => p.status)).toEqual(['Ready', 'Asleep'])
    expect(view(house.state('Mia')).button.action).toBe('ready') // Mia did not say anything

    const later = evening(['Alex'], ['Mia'])
    later.picks('Mia', 'enough')
    later.does('Mia', { type: 'asleep', asleep: true })
    later.settle()
    expect(later.card('Alex')).not.toBeNull()
    later.picks('Alex', 'more')
    for (const name of ['Alex', 'Mia']) expect(later.note(name)).toBe('Enough for today. Good night!')
  })
  it('goes on when the one everybody waits for leaves', () => {
    const house = evening(['Alex'], ['Mia'], ['Theo'])
    house.picks('Alex', 'more')
    house.picks('Mia', 'more')
    expect(house.film('Alex')).toBe(file(4))
    house.gone('Theo', 'left')
    house.settle()
    for (const name of ['Alex', 'Mia']) expect(house.film(name)).toBe(file(5))
  })
  it('lets somebody look for the file, before or after the answers', () => {
    const found = `D:/other/${file(5)}`
    const house = evening(['Alex'], ['Mia', { has: false }])
    house.does('Mia', { type: 'found', next: 'D:/other/x.mkv', episode: 6 })
    expect(house.note('Mia')).toBe('That is episode 6. We need episode 5.')
    house.does('Mia', { type: 'found', next: found, episode: 5 })
    house.settle()
    for (const name of ['Alex', 'Mia']) expect(house.card(name)).toMatchObject({ text: 'Episode 5 is ready.', find: false })

    const late = evening(['Alex'], ['Mia', { has: false }])
    late.picks('Mia', 'more')
    late.picks('Alex', 'more')
    expect(late.film('Alex')).toBe(file(5))
    expect(late.card('Mia')).toEqual({ title: 'One more?', text: 'Episode 5 is not in your folder.', hint: '', answers: [], find: true, enabled: true })
    expect(view(late.state('Alex')).people.find((p) => p.name === 'Mia')?.status).toBe('Not ready yet')
    late.does('Mia', { type: 'found', next: found, episode: null }) // a name without a number: they know best
    late.settle()
    expect(late.film('Mia')).toBe(file(5))
    expect(view(late.state('Alex'))).toMatchObject({ button: { action: 'start', enabled: true } })
  })
  it('picking another film instead of the missing one does not make me ready', () => {
    const house = evening(['Alex'], ['Mia', { has: false }])
    house.picks('Mia', 'more')
    house.picks('Alex', 'more')
    house.does('Mia', { type: 'video', mine: video(null, null) })
    house.settle()
    expect(view(house.state('Mia')).button.action).toBe('ready')
    expect(house.note('Mia')).toBeNull()
  })
  it('a next episode that does not open leaves nothing behind', () => {
    const house = evening(['Alex'], ['Mia'])
    const { state } = house.seats.get('Mia') ?? {}
    house.does('Mia', { type: 'wish', wish: 'more' })
    house.does('Alex', { type: 'wish', wish: 'more' })
    // Mia hears both answers, but her file is broken
    const mia = house.seats.get('Mia')
    for (let next = mia?.inbox.shift(); next; next = mia?.inbox.shift()) house.does('Mia', next)
    expect(mia?.busy.pop()?.type).toBe('video')
    house.does('Mia', { type: 'badVideo' })
    expect(state?.round).not.toBeNull()
    expect(house.note('Mia')).toBe('This video does not open. Try another one.')
    house.does('Mia', { type: 'video', mine: video(5, null) })
    house.settle()
    expect(view(house.state('Mia')).button.action).toBe('ready')
  })
  it('asks when people go back to the sofa during the credits, but not in the middle', () => {
    for (const [position, asks] of [[LENGTH - 60, true], [700, false]] as const) {
      const house = new House()
      house.join('Alex')
      house.join('Mia')
      house.watch()
      house.position = position
      house.all({ event: 'playback', paused: false, position })
      house.settle()
      house.does('Alex', { type: 'bridge', event: { event: 'film', action: 'back', data: null } })
      house.settle()
      expect(house.card('Alex')).toBeNull() // Mia still sits in front of the film
      house.does('Mia', { type: 'bridge', event: { event: 'film', action: 'back', data: null } })
      house.settle()
      for (const name of ['Alex', 'Mia']) expect(house.card(name) !== null).toBe(asks)
      if (!asks) continue
      house.picks('Mia', 'more')
      house.picks('Alex', 'more')
      for (const name of ['Alex', 'Mia']) expect(house.film(name)).toBe(file(5))
      expect(house.position).toBe(0)
    }
  })
  it('skipping the last ending ends the episode for everybody', () => {
    const house = new House()
    house.join('Alex')
    house.join('Mia')
    house.watch()
    house.does('Mia', { type: 'bridge', event: { event: 'film', action: 'finish', data: null } })
    house.settle()
    expect([house.paused, house.position]).toEqual([true, 0])
    for (const name of ['Alex', 'Mia']) expect(house.card(name)).toMatchObject({ text: 'Episode 5 is ready.' })
  })
  it('survives nonsense', () => {
    const house = evening(['Alex'], ['Mia'])
    for (const data of [null, 5, [], [5], [5, 9], [5, 'length'], [4, 0], ['5', 0], [5, -1], [5, 0.5]]) {
      house.does('Alex', { type: 'bridge', event: { event: 'signal', from: 'Mia', me: false, kind: 'vote', data } })
    }
    expect(house.state('Alex').round?.wishes).toEqual({})
    for (const more of ['5', NaN, 1e9, 5.5, null]) {
      house.does('Alex', { type: 'bridge', event: { event: 'signal', from: 'Mia', me: false, kind: 'look', data: ['Mia', 0, 0, 'sMia', '', 0, 0, 0, 0, '', more] } })
      expect(house.state('Alex').friends['Mia']?.next).toBe(0)
    }
  })

  it('all come to the same result, whatever arrives when', () => {
    let seed = 11
    const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647
    const results = new Map<string, number>()
    for (let evening = 0; evening < 1500; evening++) {
      const house = new House(random)
      const names = ['Alex', 'Mia', 'Theo', 'Jonas', 'Nora'].slice(0, 2 + Math.floor(random() * 4))
      for (const name of names) house.join(name, { has: random() < 0.8 })
      house.watch().end(names[Math.floor(random() * names.length)])
      const last = new Map<string, Wish>()
      let gone = false
      for (let i = 0; i < 40; i++) {
        house.settle(false)
        const name = names[Math.floor(random() * names.length)] ?? ''
        if (!gone && random() < 0.02) {
          gone = true
          house.gone(name, 'left')
        }
        if (random() < 0.05) house.does(name, { type: 'asleep', asleep: random() < 0.7 })
        const card = house.card(name)
        if (card?.find && random() < 0.2) house.does(name, { type: 'found', next: `D:/other/${file(5)}`, episode: 5 })
        if (!card || card.answers.length === 0) continue
        const wish = WISHES[Math.floor(random() ** 2 * 3)] ?? 'more'
        last.set(name, wish)
        house.does(name, { type: 'wish', wish })
      }
      house.settle()
      const ends = [...house.seats.values()].map(({ result, state }) => result ?? (view(state).more ? 'asks' : 'nothing'))
      expect(new Set(ends).size, `evening ${evening}: ${ends.join(' | ')}`).toBe(1)
      const end = ends[0] ?? ''
      results.set(end, (results.get(end) ?? 0) + 1)
      if (end.startsWith('One more!')) for (const [name, { state }] of house.seats) expect(state).toMatchObject(state.round ? { wantsReady: false, mine: { fileName: file(4) } } : { wantsReady: last.get(name) === 'more', mine: { fileName: file(5) } })
      if (end === ENOUGH) for (const { state } of house.seats.values()) expect(state).toMatchObject({ wantsReady: false, mine: { fileName: file(4) } })
    }
    expect([...results.keys()].sort()).toEqual(expect.arrayContaining(['One more! Now comes episode 5.', 'Short break! Press "I am ready" when you are back.', ENOUGH, 'nothing']))
    for (const n of results.values()) expect(n).toBeGreaterThan(5)
  })
})
