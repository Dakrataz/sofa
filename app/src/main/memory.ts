/** What Sofa remembers about films: where we stopped, and the languages somebody chose. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import type { Languages, TrackWish } from '../shared/types.ts'
import { log } from './log.ts'

const FILMS_MAX = 300

interface Memory {
  languages: Languages
  /** "file name|seconds" → where we stopped. The newest is the last one. */
  places: Record<string, number>
}

const path = (): string => join(app.getPath('userData'), 'films.json')
// The name and the length, not the folder: a film may move to another drive
const key = (fileName: string, duration: number): string => `${fileName}|${Math.round(duration)}`

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const wish = (v: unknown): TrackWish | null =>
  isObject(v) && typeof v['lang'] === 'string' ? { lang: v['lang'], title: typeof v['title'] === 'string' ? v['title'] : null } : null

/** Makes something usable out of anything, such as an old or broken file. */
export function tidyMemory(value: unknown): Memory {
  const m = isObject(value) ? value : {}
  const l = isObject(m['languages']) ? m['languages'] : {}
  const places = isObject(m['places']) ? m['places'] : {}
  return {
    languages: { audio: wish(l['audio']), sub: isObject(l['sub']) && l['sub']['off'] === true ? { off: true } : wish(l['sub']) },
    places: Object.fromEntries(
      Object.entries(places).filter((entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] > 0),
    ),
  }
}

let memory: Memory | null = null

function load(): Memory {
  if (memory) return memory
  try {
    memory = tidyMemory(JSON.parse(readFileSync(path(), 'utf8')))
  } catch {
    memory = tidyMemory(null) // the first time
  }
  return memory
}

function save(next: Memory): void {
  memory = next
  try {
    mkdirSync(app.getPath('userData'), { recursive: true })
    writeFileSync(path(), JSON.stringify(next, null, 2))
  } catch (e) {
    log('problem', `could not save what we remember: ${String(e)}`)
  }
}

export const lastLanguages = (): Languages => load().languages
export const saveLanguages = (languages: Languages): void => save({ ...load(), languages })

export const placeOf = (fileName: string, duration: number): number | null => load().places[key(fileName, duration)] ?? null

export function savePlace(fileName: string, duration: number, place: number | null): void {
  const { [key(fileName, duration)]: _, ...others } = load().places
  const entries = Object.entries(others)
  if (place !== null) entries.push([key(fileName, duration), place])
  save({ ...load(), places: Object.fromEntries(entries.slice(-FILMS_MAX)) })
}
