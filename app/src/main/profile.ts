/** Name, room, character and settings, remembered for next time. */
import { randomInt } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { newRoomName, tidyRoom } from '../shared/rooms.ts'
import { LANGUAGES } from '../shared/texts.ts'
import { LOOK_COUNT, NAME_MAX, THEME_COUNT, WEAR_COUNT, type Profile } from '../shared/types.ts'
import { log } from './log.ts'

const path = (): string => join(app.getPath('userData'), 'profile.json')

export const freshRoom = (): string => newRoomName((below) => randomInt(below))

/** Makes a usable profile out of anything, such as an old or broken file. */
export function tidyProfile(value: unknown): Profile {
  const p = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  const oneOf = (count: number, value: unknown): number => (Number.isInteger(value) && Number(value) >= 0 && Number(value) < count ? Number(value) : 0)
  return {
    name: typeof p['name'] === 'string' ? p['name'].trim().slice(0, NAME_MAX).trim() : '',
    room: (typeof p['room'] === 'string' && tidyRoom(p['room'])) || freshRoom(),
    solo: p['solo'] === true,
    look: oneOf(LOOK_COUNT, p['look']),
    wears: oneOf(WEAR_COUNT, p['wears']),
    theme: oneOf(THEME_COUNT, p['theme']),
    light: p['light'] === true,
    language: LANGUAGES.map(([language]) => language).find((language) => language === p['language']) ?? null,
  }
}

export function loadProfile(): Profile {
  try {
    return tidyProfile(JSON.parse(readFileSync(path(), 'utf8')))
  } catch {
    return tidyProfile(null) // the first time
  }
}

export function saveProfile(profile: Profile): void {
  try {
    mkdirSync(app.getPath('userData'), { recursive: true })
    writeFileSync(path(), JSON.stringify(profile, null, 2))
  } catch (e) {
    log('problem', `could not save the profile: ${String(e)}`)
  }
}
