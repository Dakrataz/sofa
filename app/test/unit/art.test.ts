import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { homeLanguages, languageNames } from '../../src/shared/languages.ts'
import { texts } from '../../src/shared/texts.ts'
import { looks, reactions, wearables, wornBy } from '../../src/renderer/src/looks.ts'
import { LOOK_COUNT, POSES, REACTION_COUNT, THEME_COUNT, WEAR_COUNT } from '../../src/shared/types.ts'

const lua = (name: string): string => readFileSync(join(import.meta.dirname, '../../../film/scripts/sofa', name), 'utf8')

it('the characters look the same on the sofa and on top of the film', () => {
  const art = lua('art.lua')
  const shapes = art.slice(art.indexOf('art.looks'), art.indexOf('art.cap'))
  const colours = [...shapes.matchAll(/colour = '(\w+)', skin = '(\w+)', shirt = '(\w+)'(?:, cap = '(\w+)')?/g)].map((m) => m.slice(1, 5))
  expect(colours).toEqual(looks.map((l) => [l.hairColor, l.skin, l.shirt, l.cap].map((c) => c?.slice(1))))
  for (const { hair } of looks) expect(art).toContain(hair)
  const accents = [...shapes.matchAll(/main = '(\w+)', dark = '(\w+)'(, bun = true)?/g)].map((m) => [m[1], m[2], m[3] !== undefined])
  expect(accents).toEqual(looks.map((l) => [l.main.slice(1), l.dark.slice(1), l.bun === true]))
})

it('everything they can wear is the same too, and so are the reactions', () => {
  const art = lua('art.lua')
  const worn = (from: string, to: string): unknown[] =>
    [...art.slice(art.indexOf(from), art.indexOf(to)).matchAll(/d = '([^']+)', paint = '(\w+)'(?:, line = (\d+))?/g)].map((m) => ({ d: m[1], paint: m[2], ...(m[3] && { line: Number(m[3]) }) }))
  expect(worn('art.wearables', 'art.hat =')).toEqual(wearables.flat())
  const bun = looks.find((l) => l.bun)
  expect(worn('art.hat_beside_bun', 'local face')).toEqual(bun && wornBy(bun, 3))
  for (const { a, b, more = [], line } of reactions) {
    for (const d of [a, b, line ?? '']) expect(art).toContain(d)
    for (const { d, colour } of more) expect(art).toContain(`d = '${d}', colour = '${colour.slice(1)}'`)
  }
})

it('there are as many words and drawings as the numbers promise', () => {
  expect(looks).toHaveLength(LOOK_COUNT)
  expect(texts.start.looks).toHaveLength(LOOK_COUNT)
  expect(wearables).toHaveLength(WEAR_COUNT)
  expect(texts.start.wears).toHaveLength(WEAR_COUNT)
  expect(texts.themes.names).toHaveLength(THEME_COUNT)
  expect(reactions).toHaveLength(REACTION_COUNT)
  expect(texts.reactions.names).toHaveLength(REACTION_COUNT)
  expect(POSES.slice(-REACTION_COUNT)).toEqual(['heart', 'laugh', 'wow', 'cry', 'corn'])
})

it('every word that the film window uses is in texts.ts', () => {
  const used = new Set([...`${lua('screen.lua')}${lua('tracks.lua')}${lua('main.lua')}`.matchAll(/words\.(\w+)/g)].map((m) => m[1]))
  expect([...used].sort()).toEqual(Object.keys(texts.film.words).sort())
})

it('knows the languages of a computer', () => {
  expect(homeLanguages(['de-DE', 'en-US', 'de'])).toEqual(['de', 'en'])
  expect(homeLanguages([])).toEqual(['en'])
  expect(languageNames()).toMatchObject({ de: 'German', ja: 'Japanese' })
})
