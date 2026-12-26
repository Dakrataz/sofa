import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { homeLanguages, languageNames } from '../../src/shared/languages.ts'
import { texts } from '../../src/shared/texts.ts'
import { looks } from '../../src/renderer/src/looks.ts'

const lua = (name: string): string => readFileSync(join(import.meta.dirname, '../../../film/scripts/sofa', name), 'utf8')

it('the characters look the same on the sofa and on top of the film', () => {
  const art = lua('art.lua')
  const shapes = art.slice(art.indexOf('art.looks'), art.indexOf('art.cap'))
  const colours = [...shapes.matchAll(/colour = '(\w+)', skin = '(\w+)', shirt = '(\w+)'(?:, cap = '(\w+)')?/g)].map((m) => m.slice(1, 5))
  expect(colours).toEqual(looks.map((l) => [l.hairColor, l.skin, l.shirt, l.cap].map((c) => c?.slice(1))))
  for (const { hair } of looks) expect(art).toContain(hair)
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
