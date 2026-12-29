/** Every sentence exists in both languages, and both say the same things. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { findNext } from '../../src/main/next.ts'
import { nextEpisode } from '../../src/shared/film.ts'
import { invite as invited, readInvite } from '../../src/shared/rooms.ts'
import { languageOf, speak, texts, type Texts } from '../../src/shared/texts.ts'
import { german } from '../../src/shared/texts.de.ts'

afterEach(() => speak('en'))

/** Calls every function with the same made-up values, so there is only text left. */
function flat(value: unknown, path = ''): [string, string][] {
  if (typeof value === 'string') return [[path, value]]
  if (typeof value === 'function') {
    if (path === 'details') return [[path, (value as Texts['details'])({ resolution: '4K', hdr: true, time: '1' })]]
    const say = value as (...args: unknown[]) => string
    const args = /names|missing/i.test(path) || path === 'room.startWithout' ? [['Theo', 'Mia']] : ['1', '2']
    return [[path, say(...args)]]
  }
  return Object.entries(value as object).flatMap(([key, inner]) => flat(inner, path ? `${path}.${key}` : key))
}

it('takes German for a German computer, and English for all others', () => {
  expect(languageOf(['de-DE', 'en-US'])).toBe('de')
  expect(languageOf(['de-AT'])).toBe('de')
  expect(languageOf(['en-US', 'de-DE'])).toBe('en')
  expect(languageOf(['fr-FR', 'de-DE'])).toBe('de')
  expect(languageOf(['ja'])).toBe('en')
  expect(languageOf([])).toBe('en')
})

it('has every sentence in German, with the same gaps to fill in', () => {
  const english = flat(texts)
  const other = flat(german)
  expect(other.map(([path]) => path)).toEqual(english.map(([path]) => path))
  const gaps = (text: string): string[] => (text.match(/%[ds]|\b[12]\b|Theo|Mia/g) ?? []).sort()
  for (const [i, [path, text]] of other.entries()) {
    expect(text.trim() === '', path).toBe(english[i]?.[1].trim() === '')
    expect(gaps(text), path).toEqual(gaps(english[i]?.[1] ?? ''))
    expect(text, path).not.toMatch(/ {2}|\s$|undefined|—/)
  }
})

it('is really in German, apart from words that are the same', () => {
  const same = flat(german).filter(([path, text]) => text !== '' && flat(texts).some(([p, t]) => p === path && t === text)).map(([, text]) => text)
  expect(new Set(same)).toEqual(new Set(['Sofa', 'Popcorn', 'Chat', 'Offline', 'Snacks', '1, 2']))
})

it('an invite from a German Sofa opens the room in every Sofa', () => {
  const invite = (language: 'en' | 'de'): string => {
    speak(language)
    return invited('paper-crane-12')
  }
  for (const language of ['en', 'de'] as const) {
    const text = invite(language)
    expect(readInvite(text)).toBe('paper-crane-12')
    // This is how 0.1 and 0.2 look for it
    expect([...text.matchAll(/room:[ \t]*(\S+)/gi)].at(-1)?.[1]).toBe('paper-crane-12')
  }
  expect(readInvite('Raum: paper-crane-12')).toBe('paper-crane-12')
})

describe('the next episode', () => {
  const at = '[Group] Paper Birds - 04 (1080p) [A1B2].mkv'
  it('has the same title and season, and the next number', () => {
    const files = ['[Group] Paper Birds - 03 (1080p) [FFFF].mkv', at, '[Group] Paper Birds - 05 (1080p) [C3D4].mkv', '[Group] Paper Birds - 06 (1080p) [E5F6].mkv', '[Group] Harbour - 05 (1080p).mkv']
    expect(nextEpisode(at, files)).toBe(files[2])
    expect(nextEpisode('Show S01E09.mkv', ['Show S02E10.mkv', 'Show S01E10.mp4', 'Show S01E10.srt'])).toBe('Show S01E10.mp4')
  })
  it('is the copy that looks most like this one', () => {
    expect(nextEpisode(at, ['[Other] Paper Birds - 05 (720p).mkv', '[Group] Paper Birds - 05 (1080p) [C3D4].mkv'])).toBe('[Group] Paper Birds - 05 (1080p) [C3D4].mkv')
  })
  it('is nothing rather than something wrong', () => {
    expect(nextEpisode(at, [at])).toBeNull()
    expect(nextEpisode(at, ['Paper Birds - 05.ass', 'Paper Birds - 05.mkv.part'])).toBeNull()
    expect(nextEpisode('The Lighthouse (2019).mkv', ['The Lighthouse 2.mkv'])).toBeNull()
    expect(nextEpisode('Show S01E12.mkv', ['Show S02E01.mkv'])).toBeNull()
  })
  it('is found in the same folder', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'sofa-next-'))
    for (const name of ['Show - 01.mkv', 'Show - 02.mkv']) writeFileSync(join(folder, name), '')
    expect(await findNext(join(folder, 'Show - 01.mkv'))).toBe(join(folder, 'Show - 02.mkv'))
    expect(await findNext(join(folder, 'Show - 02.mkv'))).toBeNull()
    rmSync(folder, { recursive: true })
    expect(await findNext(join(folder, 'Show - 01.mkv'))).toBeNull()
  })
})
