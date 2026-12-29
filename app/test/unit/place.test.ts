/** Where we stopped, when several people come back. Nobody may find the film at 0:00 again, and nobody may be pulled away. */
import { describe, expect, it } from 'vitest'
import { view } from '../../src/main/room.ts'
import { House } from './house.ts'

const chance = (seed: number) => (): number => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}

/** Everybody closed Sofa, and all of them come back. The messages arrive in another order each time. */
function comeBack(seed: number, people: [string, Parameters<House['join']>[1]][], between = true): House {
  const house = new House(chance(seed))
  for (const [name, more] of people) {
    house.join(name, more)
    if (between) house.settle(false)
  }
  house.settle()
  return house
}
const places = (house: House): number[] => [...house.seats.values()].map(({ state }) => state.position)

describe('coming back together', () => {
  it('carries on where we stopped, no matter who is faster', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const house = comeBack(seed, [['Alex', { place: 522 }], ['Mia', { place: 519 }], ['Theo', { place: 520 }]].slice(0, 2 + (seed % 2)) as [string, object][], seed % 3 > 0)
      expect([519, 520, 522], `seed ${seed}`).toContain(house.position)
      expect(new Set(places(house)), `seed ${seed}: ${house.jumps.join(', ')}`).toEqual(new Set([house.position]))
      expect(view(house.state('Mia')).subtitle).toContain('carries on from 08:')
    }
  })
  it('leaves the film at the beginning for a friend who opened it first and has not seen any of it', () => {
    const house = new House()
    house.join('Mia')
    house.settle()
    house.join('Alex', { place: 522 })
    house.settle()
    expect(house.jumps).toEqual([])
  })
  it('does not undo "Start from the beginning"', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const house = comeBack(seed, [['Alex', { place: 522 }], ['Mia', { place: 519 }]])
      house.does('Alex', { type: 'startOver' })
      house.settle()
      expect(places(house)).toEqual([0, 0])
      house.join('Theo', { place: 520 })
      house.settle()
      expect(places(house), `seed ${seed}`).toEqual([0, 0, 0])
    }
  })
  it('never moves a film that somebody watches', () => {
    const house = new House()
    house.join('Alex')
    house.join('Mia', { place: 300 })
    house.watch()
    house.jumps = []
    house.join('Theo', { place: 520 })
    house.settle()
    expect(house.jumps).toEqual([])
  })
  it('does not ask an older Sofa, which would not understand it', () => {
    const house = comeBack(1, [['Alex', { place: 522 }], ['Mia', { place: 519, old: true }]], false)
    expect([0, 519, 522]).toContain(house.position)
    expect(new Set(places(house)).size).toBe(1)
  })
  it('is for the same episode only', () => {
    const house = comeBack(3, [['Alex', { place: 522, episode: 4 }]])
    house.join('Mia', { place: 300, episode: 5 })
    house.settle()
    expect(house.jumps).toEqual([522])
  })
})
