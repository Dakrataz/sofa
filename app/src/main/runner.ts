/** Carries out what room.ts decides: bridge, timers, windows. */
import type { AppState, Language, Languages, ProblemCode, Profile } from '../shared/types.ts'
import type { Bridge } from './bridge.ts'
import { filmView, type Setup } from './film-view.ts'
import type { BridgeEvent } from './protocol.ts'
import { emptyRoom, seated, step, view, type Effect, type Input, type MyVideo, type RoomState, type Timer } from './room.ts'

export interface World {
  startBridge(profile: Profile, film: string, onEvent: (e: BridgeEvent) => void, onEnd: () => void): Bridge
  /** a point on the screen where the film should open */
  filmScreen(): [number, number] | undefined
  focusApp(): void
  /** blinks in the taskbar, if somebody is doing something else */
  callApp(): void
  diagnose(): Promise<ProblemCode>
  changed(state: AppState): void
  problem(code: ProblemCode): void
  rememberPlace(film: MyVideo): void
  rememberLanguages(languages: Languages): void
  rememberProfile(profile: Profile): void
  /** the file with the next episode in the same folder, or null */
  findNext(film: MyVideo): Promise<string | null>
  /** as if somebody had picked it */
  openFilm(path: string): void
  /** seconds since somebody used mouse or keys, in any window */
  idle(): number
  /** after how many of these seconds somebody is asleep */
  sleepAfter: number
  /** how long a second of a break takes, in ms. Only tests have less time */
  second: number
}

export interface Me {
  profile: Profile
  languages: Languages
  /** made up new each time Sofa starts */
  session: string
  version: string
  /** asked once Electron is ready */
  setup: () => Setup
}

const LOOK_EVERY = 2_000

export class Runner {
  #state: RoomState
  #bridge: Bridge | null = null
  #timers = new Map<Timer | `calm ${number}`, NodeJS.Timeout>()
  #sleep: NodeJS.Timeout | undefined
  #rest: NodeJS.Timeout | undefined
  #world: World
  #setup: () => Setup
  /** what the film window knows already */
  #shown = ''

  constructor(me: Me, world: World) {
    this.#state = { ...emptyRoom(me.profile), languages: me.languages, session: me.session, version: me.version }
    this.#setup = me.setup
    this.#world = world
  }

  get view(): AppState {
    return view(this.#state)
  }

  get hasVideo(): boolean {
    return this.#state.mine !== null
  }

  /** what somebody chose here, or null for the one of the computer */
  get language(): Language | null {
    return this.#state.profile.language
  }

  get light(): boolean {
    return this.#state.profile.light
  }

  sit(profile: Profile): void {
    const { mine, phase } = this.#state
    if (mine && phase === 'start') this.handle({ type: 'seat', profile, mine })
  }

  handle(input: Input): void {
    const { problem: before, phase } = this.#state
    const [next, effects] = step(this.#state, input)
    const changed = next !== this.#state
    this.#state = next
    if (next.problem && next.problem !== before) this.#world.problem(next.problem)
    for (const effect of effects) this.#carryOut(effect)
    if (next.phase !== phase) this.#watchForSleep()
    if (changed) this.#world.changed(this.view)
    this.#showOnFilm()
  }

  #showOnFilm(): void {
    if (!this.#bridge || !(seated(this.#state) || this.#state.phase === 'seating')) return
    const state = filmView(this.#state, this.#setup())
    const text = JSON.stringify(state)
    if (text === this.#shown) return
    this.#shown = text
    this.#bridge.send({ cmd: 'film', state })
  }

  /** Only while waiting. Counts from the moment somebody sat down, because during a film the mouse rests for two hours. */
  #watchForSleep(): void {
    clearInterval(this.#sleep)
    if (this.#state.phase !== 'waiting') return
    const since = Date.now()
    this.#sleep = setInterval(() => {
      const seconds = Math.min(this.#world.idle(), (Date.now() - since) / 1000)
      this.handle({ type: 'asleep', asleep: seconds >= this.#world.sleepAfter })
    }, LOOK_EVERY)
  }

  /** Counts by the clock of the computer. Timers are always a little late, and ten minutes are 600 of them. */
  #countBreak(seconds: number): void {
    clearTimeout(this.#rest)
    const { second } = this.#world
    const end = Date.now() + seconds * second
    const next = (left: number): void => {
      if (left === 0) return
      this.#rest = setTimeout(() => {
        const now = Math.min(left - 1, Math.max(0, Math.ceil((end - Date.now()) / second)))
        next(now) // first, because the answer to this may be a new time
        this.handle({ type: 'rest', left: now })
      }, end - (left - 1) * second - Date.now())
    }
    next(seconds)
  }

  async close(): Promise<void> {
    clearInterval(this.#sleep)
    clearTimeout(this.#rest)
    for (const timer of this.#timers.values()) clearTimeout(timer)
    this.#timers.clear()
    const bridge = this.#bridge
    this.#bridge = null
    await bridge?.stop()
  }

  #carryOut(effect: Effect): void {
    switch (effect.do) {
      case 'startBridge': {
        void this.#bridge?.stop()
        this.#shown = ''
        const { profile, mine } = this.#state
        if (!mine) return
        this.#bridge = this.#world.startBridge(
          profile,
          mine.path,
          (event) => this.handle({ type: 'bridge', event }),
          () => {
            this.#bridge = null
            this.handle({ type: 'bridgeEnded' })
          },
        )
        return
      }
      case 'stopBridge':
        void this.#bridge?.stop()
        this.#bridge = null
        return
      case 'send':
        this.#bridge?.send(effect.command)
        return
      case 'load':
        if (this.#state.mine) this.#bridge?.send({ cmd: 'load', file: this.#state.mine.path, from_start: effect.fromStart })
        return
      case 'showFilm': {
        const at = this.#world.filmScreen()
        this.#bridge?.send({ cmd: 'window', visible: true, fullscreen: true, ...(at && { at }) })
        return
      }
      case 'focusApp':
        this.#world.focusApp()
        return
      case 'callApp':
        this.#world.callApp()
        return
      case 'rest':
        this.#countBreak(effect.seconds)
        return
      case 'rememberPlace':
        if (this.#state.mine) this.#world.rememberPlace(this.#state.mine)
        return
      case 'rememberLanguages':
        this.#world.rememberLanguages(this.#state.languages)
        return
      case 'rememberProfile':
        this.#world.rememberProfile(this.#state.profile)
        return
      case 'lookForNext': {
        const { mine } = this.#state
        if (mine) void this.#world.findNext(mine).then((next) => this.handle({ type: 'next', of: mine.path, next }))
        return
      }
      case 'openNext':
        if (this.#state.mine?.next) this.#world.openFilm(this.#state.mine.next)
        return
      case 'calm': {
        const { n, ms } = effect
        const calm = (): void => {
          this.#timers.delete(`calm ${n}`)
          this.handle({ type: 'calm', n })
        }
        this.#timers.set(`calm ${n}`, setTimeout(calm, ms))
        return
      }
      case 'diagnose':
        void this.#world.diagnose().then((code) => {
          // The answer takes a moment. Maybe somebody left, or the server answered after all.
          if (this.#state.phase === 'seating' || (this.#state.phase !== 'start' && !this.#state.online)) {
            this.handle({ type: 'problem', code })
          }
        })
        return
      case 'timer':
        clearTimeout(this.#timers.get(effect.timer))
        this.#timers.set(effect.timer, setTimeout(() => this.handle({ type: effect.timer }), effect.ms))
        return
      case 'cancel':
        clearTimeout(this.#timers.get(effect.timer))
        this.#timers.delete(effect.timer)
        return
    }
  }
}
