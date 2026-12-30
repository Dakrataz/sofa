/** Watching alone: the same rules, but nobody to wait for. */
import { beforeEach, describe, expect, it } from 'vitest'
import { filmView } from '../../src/main/film-view.ts'
import { step, view, type Effect, type Input } from '../../src/main/room.ts'
import { file, House } from './house.ts'

const setup = { home: ['en'], names: {}, quiet: false }
const ALEX = 'Alex'

let house: House
const state = () => house.state(ALEX)
const film = () => filmView(state(), setup)
const does = (input: Input): void => {
  house.does(ALEX, input)
  house.settle()
}
const press = (): void => does({ type: 'press', button: 'start' })
const on = (action: string, data: unknown = null): void => does({ type: 'bridge', event: { event: 'film', action, data } })

/** what my app sends to the film, in this order */
let sent: string[] = []
function listen(): void {
  sent = []
  const carryOut = house.does.bind(house)
  house.does = (name, input) => {
    const effects: Effect[] = step(house.state(name), input)[1]
    sent.push(...effects.flatMap((e) => (e.do === 'send' && ['seek', 'play', 'pause'].includes(e.command.cmd) ? [e.command.cmd] : e.do === 'showFilm' ? ['show'] : [])))
    carryOut(name, input)
  }
}

beforeEach(() => {
  house = new House()
  listen()
})

describe('watching alone', () => {
  it('opens the film by itself, without a countdown', () => {
    house.join(ALEX, { solo: true })
    expect(view(state())).toMatchObject({ phase: 'seating', solo: true })
    house.settle()
    expect(view(state()).phase).toBe('film')
    expect(sent).toEqual(['show', 'play'])
    expect(house.paused).toBe(false)
  })
  it('first goes to where we stopped, and only then plays', () => {
    for (let i = 0; i < 50; i++) {
      house = new House()
      listen()
      house.join(ALEX, { solo: true, place: 522 })
      house.settle()
      expect(sent).toEqual(['seek', 'show', 'play'])
      expect([house.position, house.paused, state().phase]).toEqual([522, false, 'film'])
    }
  })
  it('waits for the word of the server before it plays', () => {
    house.join(ALEX, { solo: true, place: 522 })
    const inbox = house.seats.get(ALEX)?.inbox ?? []
    for (let next = inbox.shift(); next && sent.length === 0; next = inbox.shift()) house.does(ALEX, next)
    expect(sent).toEqual(['seek'])
    expect(view(state())).toMatchObject({ phase: 'waiting', button: { label: 'Watch now', enabled: true } })
  })
  it('shows nothing about friends', () => {
    house.join(ALEX, { solo: true })
    house.settle()
    does({ type: 'bridge', event: { event: 'chat', from: 'x', me: true, text: 'hi' } })
    on('react', 1)
    house.pause(ALEX)
    expect(film()).toMatchObject({ solo: true, people: [], card: null })
    on('back')
    expect(view(state())).toMatchObject({ phase: 'waiting', solo: true, canReact: false, lonely: null, startWithout: null, note: 'Your film waits for you here.' })
    expect(view(state()).people).toMatchObject([{ name: ALEX, status: 'That is you', canPoke: false }])
  })
  it('goes back to the sofa and carries on from there', () => {
    house.join(ALEX, { solo: true })
    house.settle()
    house.all({ event: 'playback', paused: false, position: 300 })
    house.position = 300
    house.settle()
    on('back')
    expect(house.paused).toBe(true)
    expect(view(state())).toMatchObject({ phase: 'waiting', subtitle: 'Episode 4, carries on from 05:00', canStartOver: true, button: { action: 'start', label: 'Watch now', enabled: true } })
    sent = []
    press()
    expect(view(state()).phase).toBe('film')
    expect(sent).toEqual(['show', 'play'])
  })
  it('can start from the beginning, also for somebody who presses quickly', () => {
    house.join(ALEX, { solo: true })
    house.settle()
    house.all({ event: 'playback', paused: false, position: 300 })
    house.position = 300
    house.settle()
    on('back')
    sent = []
    house.does(ALEX, { type: 'startOver' })
    house.does(ALEX, { type: 'press', button: 'start' })
    expect(sent).toEqual(['seek'])
    house.settle()
    expect(sent).toEqual(['seek', 'show', 'play'])
    expect(house.position).toBe(0)
  })
  it('asks "One more?", and opens the next one by itself', () => {
    house.join(ALEX, { solo: true })
    house.settle()
    house.end()
    house.settle()
    const { more } = view(state())
    expect(more).toMatchObject({ title: 'One more?', text: 'Episode 5 is ready.', hint: '' })
    expect(more?.answers.map((a) => a.wish)).toEqual(['more', 'enough'])
    does({ type: 'wish', wish: 'more' })
    expect([house.film(ALEX), state().phase, house.position, house.paused]).toEqual([file(5), 'film', 0, false])
  })
  it('stops when it is enough, and when there is no next one', () => {
    house.join(ALEX, { solo: true })
    house.settle()
    house.end()
    house.settle()
    does({ type: 'wish', wish: 'enough' })
    expect(view(state())).toMatchObject({ phase: 'waiting', more: null, note: 'Enough for today. Good night!', button: { label: 'Watch now', enabled: true } })
    press()
    expect(view(state()).phase).toBe('film')

    house = new House()
    house.join(ALEX, { solo: true, has: false })
    house.settle()
    house.end()
    house.settle()
    expect(view(state())).toMatchObject({ phase: 'waiting', more: null, note: 'That was it! What is next?' })
  })
  it('does not open the film again after somebody closed its window', () => {
    house.join(ALEX, { solo: true })
    house.settle()
    does({ type: 'bridgeEnded' })
    expect(view(state())).toMatchObject({ phase: 'waiting', note: 'Your film waits for you here.' })
    house.all({ event: 'connection', online: true })
    house.users()
    house.all({ event: 'pause', paused: true, by: null, me: false, position: 0 })
    house.all({ event: 'player_ready' })
    house.settle()
    expect(view(state())).toMatchObject({ phase: 'waiting', button: { label: 'Watch now', enabled: true } })
    does({ type: 'bridgeEnded' })
    expect(view(state()).button).toMatchObject({ label: 'Watch now', enabled: true })
    press() // before the new window is there
    expect(view(state()).button).toMatchObject({ label: 'One moment', enabled: false })
  })
  it('never talks about the internet or a server', () => {
    house.join(ALEX, { solo: true })
    for (const input of [{ type: 'seatTimeout' }, { type: 'bridge', event: { event: 'error', code: 'server_unreachable' } }] as const) {
      const [next, effects] = step(state(), input)
      expect(next.problem).toBe('player_failed')
      expect(effects.map((e) => e.do)).not.toContain('diagnose')
    }
  })
  it('works without a name', () => {
    house.join('', { solo: true })
    house.settle()
    expect(view(house.state('')).people[0]?.name).toBe('You')
    const [failed] = step(house.state(''), { type: 'problem', code: 'player_failed' })
    expect(step(failed, { type: 'retry' })[0].phase).toBe('seating')
  })
  it('asks before it goes to an invite, also to the room in my own field', () => {
    house.join(ALEX, { solo: true })
    house.settle()
    does({ type: 'invited', room: 'friday' })
    expect(view(state()).invited).toBe('friday')
    does({ type: 'answerInvite', go: true })
    expect(view(state())).toMatchObject({ phase: 'start', invited: 'friday' })
  })
})

describe('a room for friends', () => {
  it('says what to do while nobody else is there', () => {
    house.join(ALEX)
    expect(view(state()).lonely).toBeNull()
    house.settle()
    expect(view(state()).lonely).toBe('Only you are here right now. Your friends need Sofa 1.0 or newer.')
    house.join('Mia')
    house.settle()
    expect(view(state()).lonely).toBeNull()
    house.gone('Mia', 'left')
    house.settle()
    expect(view(state())).toMatchObject({ lonely: expect.any(String), note: 'Mia left.' })
  })
  it('knows real names before anybody has introduced themselves', () => {
    house.join(ALEX)
    house.settle()
    house.join('Mia')
    const inbox = house.seats.get(ALEX)?.inbox ?? []
    for (let next = inbox.shift(); next; next = inbox.shift()) house.does(ALEX, next)
    expect(state().friends).toEqual({})
    expect(view(state()).people.map((p) => p.name)).toEqual([ALEX, 'Mia'])
    house.gone('Mia', 'lost')
    for (let next = inbox.shift(); next; next = inbox.shift()) house.does(ALEX, next)
    expect(view(state()).note).toBe('Mia lost connection.')
  })
})
