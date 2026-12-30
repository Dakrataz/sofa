/** Several apps in one room, with a server that gives everybody the same messages in the same order, but not at the same time. */
import { expect } from 'vitest'
import type { BridgeCommand, BridgeEvent, BridgeUser } from '../../src/main/protocol.ts'
import { emptyRoom, step, view, type Effect, type Input, type MyVideo, type RoomState } from '../../src/main/room.ts'
import type { More, Wish } from '../../src/shared/types.ts'

export const LENGTH = 1420
export const ENOUGH = 'Enough for today. Good night!'
export const file = (episode: number | null): string => (episode === null ? 'The Lighthouse (2019).mkv' : `Paper Birds - 0${episode}.mkv`)
export const video = (episode: number | null, next: string | null): MyVideo => ({
  fileName: file(episode), path: `C:/films/${file(episode)}`, duration: LENGTH, place: null, next, video: () => ({ title: 'Paper Birds', episode: '', details: '' }),
})

/** The name on the server. Nobody may ever see it */
export const idOf = (name: string): string => `made-up-${name.length}${name.charCodeAt(0)}${name.charCodeAt(1)}`

const NEW = ['vote', 'place', 'break', 'poke']

export interface Seat {
  state: RoomState
  /** has the episode after this one */
  has: boolean
  user: BridgeUser
  /** on its way to this app */
  inbox: Input[]
  /** what this app is doing itself, such as opening a file */
  busy: Input[]
  /** an app from before "One more?". It ignores what it does not know */
  old: boolean
  /** seconds of a break that this app still counts. 0: it does not count */
  counts: number
  /** how often it blinked in the taskbar */
  calls: number
  /** what this app understood when everybody had answered */
  result: string | null
}

export class House {
  seats = new Map<string, Seat>()
  paused = true
  position = 0
  /** where somebody took the room */
  jumps: number[] = []
  random: () => number
  constructor(random: () => number = Math.random) {
    this.random = random
  }

  join(name: string, { has = true, old = false, episode = 4 as number | null, place = null as number | null, solo = false } = {}): void {
    const profile = { name, room: 'friday', solo, look: 0, wears: 0, theme: 0, light: false, language: null }
    const seat: Seat = {
      state: { ...emptyRoom(profile), session: `s${name}`, version: old ? '0.3.0' : '1.0.0' }, has, old, inbox: [], busy: [], counts: 0, calls: 0, result: null,
      user: { name: idOf(name), shown: name, me: false, ready: false, file: { name: file(episode), duration: LENGTH }, sameFile: true },
    }
    this.seats.set(name, seat)
    const mine = { ...video(episode, null), place }
    this.does(name, { type: 'seat', profile, mine })
    seat.inbox.push({ type: 'bridge', event: { event: 'connection', online: true } })
    this.users()
    seat.inbox.push(...[{ event: 'pause', paused: this.paused, by: null, me: false, position: this.position } as const, { event: 'player_ready' } as const].map((event) => ({ type: 'bridge', event }) as const))
  }
  users(): void {
    for (const [name, { inbox }] of this.seats) {
      inbox.push({ type: 'bridge', event: { event: 'users', users: [...this.seats.values()].map(({ user }) => ({ ...user, me: user.name === idOf(name) })) } })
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
    if (e.do === 'rest') seat.counts = e.seconds
    if (e.do === 'callApp') seat.calls++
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
      if (seat.old && NEW.includes(c.kind)) return
      for (const [to, { inbox, old }] of this.seats) if (!old || !NEW.includes(c.kind)) inbox.push({ type: 'bridge', event: { event: 'signal', from: idOf(name), me: to === name, kind: c.kind, data } })
    }
    if (c.cmd === 'ready') {
      seat.user = { ...seat.user, ready: c.value }
      this.users()
    }
    if (c.cmd === 'seek' || c.cmd === 'pause' || c.cmd === 'play') {
      if (c.cmd === 'seek') {
        this.position = c.position
        this.jumps.push(c.position)
        for (const [to, { inbox }] of this.seats) inbox.push({ type: 'bridge', event: { event: 'jump', position: c.position, by: idOf(name), me: to === name } })
      } else {
        this.paused = c.cmd === 'pause'
        for (const [to, { inbox }] of this.seats) inbox.push({ type: 'bridge', event: { event: 'pause', paused: this.paused, by: idOf(name), me: to === name, position: this.position } })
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
  /** somebody pauses in the film window */
  pause(name: string): void {
    const seat = this.seats.get(name)
    if (seat) this.#hears(name, seat, { cmd: 'pause' })
    this.settle()
  }
  /** time goes by, for everybody */
  wait(seconds: number): void {
    for (let i = 0; i < seconds; i++) {
      for (const [name, seat] of this.seats) if (seat.counts > 0) this.does(name, { type: 'rest', left: --seat.counts })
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
    this.all({ event: 'pause', paused: true, by: idOf(who), me: false, position: LENGTH })
    this.all({ event: 'playback', paused: true, position: LENGTH })
    this.seats.get(who)?.inbox.push({ type: 'bridge', event: { event: 'ended' } })
    return this
  }
  gone(name: string, reason: 'left' | 'lost'): void {
    this.seats.delete(name)
    this.all({ event: 'user_gone', name: idOf(name), reason })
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
