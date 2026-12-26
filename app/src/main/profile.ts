/** Name, room and character, remembered for next time. */
import { randomInt } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { newRoomName, tidyRoom } from '../shared/rooms.ts'
import { LOOK_COUNT, NAME_MAX, type Profile } from '../shared/types.ts'
import { log } from './log.ts'

const path = (): string => join(app.getPath('userData'), 'profile.json')

export const freshRoom = (): string => newRoomName((below) => randomInt(below))

/** Makes a usable profile out of anything, such as an old or broken file. */
export function tidyProfile(value: unknown): Profile {
  const p = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  const look = Number(p['look'])
  return {
    name: typeof p['name'] === 'string' ? p['name'].trim().slice(0, NAME_MAX).trim() : '',
    room: (typeof p['room'] === 'string' && tidyRoom(p['room'])) || freshRoom(),
    look: Number.isInteger(look) && look >= 0 && look < LOOK_COUNT ? look : 0,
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
