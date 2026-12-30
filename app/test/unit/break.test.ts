/** A break with a countdown, and poking somebody on the sofa. Several apps in one room. */
import { beforeEach, describe, expect, it } from 'vitest'
import { filmView } from '../../src/main/film-view.ts'
import { view } from '../../src/main/room.ts'
import type { FilmCard, FilmState } from '../../src/shared/types.ts'
import { House, idOf } from './house.ts'

let house: House
const film = (name: string): FilmState => filmView(house.state(name), { home: ['en'], names: {}, quiet: false })
const card = (name: string): FilmCard | null => film(name).card
const time = (name: string): string | undefined => (view(house.state(name)).rest ?? card(name)?.rest)?.time
const press = (name: string, id: string): void => house.does(name, { type: 'bridge', event: { event: 'film', action: 'card', data: id } })
const click = (name: string, id: string): void => {
  press(name, id)
  house.settle()
}
const chat = (name: string): string[] => film(name).chat.map((line) => `${line.who} ${line.text}`)

describe('a break during the film', () => {
  beforeEach(() => {
    house = new House()
    house.join('Alex')
    house.join('Mia')
    house.watch()
    house.pause('Alex')
  })

  it('is offered to the one who stopped the film, and everybody sees it', () => {
    expect(card('Alex')?.breaks.map((b) => b.label)).toEqual(['5 minute break', '10 minute break'])
    expect(card('Mia')?.breaks).toEqual([])
    click('Mia', 'break5')
    expect(time('Mia')).toBeUndefined()
    click('Alex', 'break5')
    for (const name of ['Alex', 'Mia']) {
      expect(card(name)).toMatchObject({ title: 'Short break', rest: { time: '05:00', less: true, more: true }, breaks: [], shrinks: true })
    }
    expect(card('Alex')?.buttons.map((b) => b.label)).toEqual(['I am back', 'Carry on together'])
    expect(card('Alex')?.choices.map((c) => c.id)).toEqual(['snacks', 'toilet', 'phone'])
    expect(card('Mia')?.buttons).toEqual([{ id: 'carry_on', label: 'Carry on together', main: true }])
    house.wait(61)
    expect([time('Alex'), time('Mia')]).toEqual(['03:59', '03:59'])
    click('Alex', 'phone')
    expect(card('Mia')?.title).toBe('Alex is on the phone')
    expect(card('Mia')?.rest?.time).toBe('03:59')
  })

  it('can be made longer and shorter by everybody, and two at the same moment both count', () => {
    click('Alex', 'break5')
    press('Alex', 'more')
    press('Mia', 'more')
    house.settle()
    expect([time('Alex'), time('Mia')]).toEqual(['07:00', '07:00'])
    for (let i = 0; i < 3; i++) click('Mia', 'less')
    expect([time('Alex'), time('Mia')]).toEqual(['04:00', '04:00'])
    expect(chat('Alex').slice(-2)).toEqual(['Mia made the break longer', 'Mia made the break shorter'])
    for (let i = 0; i < 9; i++) click('Mia', 'less')
    expect(card('Alex')?.rest).toEqual({ time: '01:00', less: false, more: true })
    for (let i = 0; i < 99; i++) click('Mia', 'more')
    expect(card('Alex')?.rest).toEqual({ time: '1:00:00', less: true, more: false })
  })

  it('never starts the film by itself, and one more minute is still possible', () => {
    click('Alex', 'break5')
    house.wait(300)
    for (const name of ['Alex', 'Mia']) expect(card(name)).toMatchObject({ title: 'The break is over', shrinks: false, rest: { time: '00:00', less: false, more: true } })
    expect(house.paused).toBe(true)
    click('Mia', 'more')
    house.wait(1)
    expect([time('Alex'), time('Mia')]).toEqual(['00:59', '00:59'])
    click('Mia', 'carry_on')
    expect([card('Alex'), card('Mia'), house.paused]).toEqual([null, null, false])
    house.wait(5)
    for (const name of ['Alex', 'Mia']) expect([house.state(name).rest, house.seats.get(name)?.counts]).toEqual([null, 0])
  })

  it('ends for everybody when somebody is back, and the film still waits', () => {
    click('Alex', 'break10')
    click('Mia', 'back') // Alex is still away
    expect(time('Alex')).toBe('10:00')
    click('Alex', 'back')
    for (const name of ['Alex', 'Mia']) {
      expect(card(name)?.title).toBe('Alex is back')
      expect(card(name)?.rest).toBeNull()
      expect(card(name)?.buttons.map((b) => b.label)).toEqual(['Carry on together'])
    }
    expect(chat('Mia').at(-1)).toBe('Alex is back')
    expect(house.paused).toBe(true)
  })

  it('is there for somebody who comes later, and on the sofa', () => {
    click('Alex', 'break5')
    house.wait(100)
    house.join('Theo')
    house.join('Jonas', { old: true })
    house.settle()
    expect(time('Theo')).toBe('03:20')
    expect(view(house.state('Theo')).rest?.title).toBe('Short break')
    expect(time('Jonas')).toBeUndefined()
    house.does('Theo', { type: 'press', button: 'join' })
    house.settle()
    expect(card('Theo')?.rest?.time).toBe('03:20')
    house.does('Mia', { type: 'bridge', event: { event: 'film', action: 'back', data: null } })
    house.settle()
    expect(view(house.state('Mia'))).toMatchObject({ phase: 'waiting', rest: { time: '03:20' } })
    house.does('Mia', { type: 'stretch', longer: true })
    house.settle()
    expect([time('Alex'), time('Mia'), time('Theo')]).toEqual(['04:20', '04:20', '04:20'])
  })

  it('does not listen to nonsense, or to a break while the film runs', () => {
    const says = (data: unknown): void => {
      house.all({ event: 'signal', from: idOf('Mia'), me: false, kind: 'break', data })
      house.settle()
    }
    for (const data of [null, [], ['start'], ['start', -5], ['start', 0], ['start', 1e9], ['start', '300'], ['is', 12.5], ['more', 60], ['back'], ['x', 300]]) says(data)
    expect(house.state('Alex').rest).toBeNull()
    says(['start', 300])
    says(['more', 3000])
    says(['is', 40])
    expect(time('Alex')).toBe('05:00')
    click('Alex', 'carry_on')
    says(['start', 300])
    expect(house.state('Alex').rest).toBeNull()
  })
})

it('"Short break" after an episode counts five minutes for everybody, and then calls them', () => {
  house = new House()
  for (const name of ['Alex', 'Mia', 'Theo']) house.join(name)
  house.watch().end().settle()
  house.picks('Alex', 'more')
  house.picks('Mia', 'break')
  house.picks('Theo', 'more')
  for (const name of ['Alex', 'Mia', 'Theo']) expect(view(house.state(name)).rest).toEqual({ title: 'Short break', time: '05:00', less: true, more: true })
  house.does('Theo', { type: 'stretch', longer: false })
  house.settle()
  house.wait(240)
  for (const name of ['Alex', 'Mia', 'Theo']) {
    expect(view(house.state(name)).rest).toEqual({ title: 'The break is over', time: '00:00', less: false, more: true })
    expect(house.seats.get(name)?.calls).toBe(1)
    house.does(name, { type: 'press', button: 'ready' })
  }
  house.settle()
  house.does('Mia', { type: 'press', button: 'start' })
  house.settle()
  for (let i = 0; i < 3; i++) for (const name of house.seats.keys()) house.does(name, { type: 'countdown' })
  house.settle()
  for (const name of ['Alex', 'Mia', 'Theo']) expect([house.state(name).phase, house.state(name).rest]).toEqual(['film', null])
})

it('a break is over for somebody on the sofa too, when the others carry on', () => {
  house = new House()
  for (const name of ['Alex', 'Mia']) house.join(name)
  house.watch()
  house.pause('Alex')
  click('Alex', 'break5')
  house.join('Theo')
  house.settle()
  expect(time('Theo')).toBe('05:00')
  click('Alex', 'carry_on')
  expect(view(house.state('Theo')).rest).toBeNull()
})

describe('poking', () => {
  const pose = (at: string, name: string): string | undefined => view(house.state(at)).people.find((p) => p.name === name)?.pose
  const canPoke = (at: string, name: string): boolean | undefined => view(house.state(at)).people.find((p) => p.name === name)?.canPoke
  const calm = (): void => {
    for (const [name, { state }] of house.seats) for (const { n } of Object.values(state.moods)) house.does(name, { type: 'calm', n })
  }
  beforeEach(() => {
    house = new House()
    for (const name of ['Alex', 'Mia', 'Theo']) house.join(name)
    house.settle()
    calm()
  })

  it('makes a friend wobble for everybody, and only calls that friend', () => {
    house.does('Alex', { type: 'poke', id: idOf('Mia') })
    house.settle()
    for (const at of ['Alex', 'Mia', 'Theo']) expect([pose(at, 'Mia'), pose(at, 'Theo')]).toEqual(['poke', 'sit'])
    expect(['Alex', 'Mia', 'Theo'].map((name) => house.note(name))).toEqual(['Alex pokes Mia.', 'Alex pokes you!', 'Alex pokes Mia.'])
    expect(['Alex', 'Mia', 'Theo'].map((name) => house.seats.get(name)?.calls)).toEqual([0, 1, 0])
    house.does('Theo', { type: 'poke', id: idOf('Mia') }) // still wobbles
    house.settle()
    expect(house.seats.get('Mia')?.calls).toBe(1)
    calm()
    house.does('Theo', { type: 'poke', id: idOf('Mia') })
    house.settle()
    expect(house.note('Mia')).toBe('Theo pokes you!')
  })

  it('is only for friends who sit here and can see it', () => {
    house.join('Jonas', { old: true })
    house.settle()
    expect(['Alex', 'Mia', 'Theo', 'Jonas'].map((name) => canPoke('Alex', name))).toEqual([false, true, true, false])
    for (const id of [idOf('Alex'), idOf('Jonas'), 'Mia', 'Nobody', '']) house.does('Alex', { type: 'poke', id })
    house.settle()
    for (const name of ['Alex', 'Mia', 'Theo', 'Jonas']) expect(house.seats.get(name)?.calls).toBe(0)
    for (const data of [null, 7, 'Nobody', [idOf('Mia')], 'Mia', `${idOf('Mia')} `]) house.all({ event: 'signal', from: idOf('Theo'), me: false, kind: 'poke', data })
    house.settle()
    expect(house.seats.get('Mia')?.calls).toBe(0)
  })

  it('leaves people alone who watch', () => {
    house.watch()
    house.join('Nora')
    house.settle()
    expect(canPoke('Nora', 'Mia')).toBe(false)
    house.all({ event: 'signal', from: idOf('Nora'), me: false, kind: 'poke', data: idOf('Mia') })
    house.settle()
    expect(house.seats.get('Mia')?.calls).toBe(0)
  })
})
