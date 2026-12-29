/** Where everything is. Tests can replace parts of it, but only while Sofa is not an installed app. */
import { existsSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { app } from 'electron'
import { languageOf } from '../shared/texts.ts'
import type { Language } from '../shared/types.ts'

interface TestSettings {
  userData?: string
  server?: string
  /** program and first arguments, instead of the real bridge or mpv */
  bridge?: string[]
  /** empty: not on this computer */
  mpv?: string[]
  /** a name that every computer with internet can look up */
  knownHost?: string
  mpvArgs?: string[]
  /** seconds without mouse and keys */
  sleepAfter?: number
  language?: Language
  /** a second of a break, in ms */
  second?: number
  /** who knows the newest version */
  newestSofa?: string
}

export const testSettings: TestSettings =
  !app.isPackaged && process.env['SOFA_TEST'] ? (JSON.parse(process.env['SOFA_TEST']) as TestSettings) : {}

if (testSettings.userData) {
  app.setPath('userData', testSettings.userData)
  app.setPath('downloads', testSettings.userData)
}

/** The project folder, or in the installed app the folder with everything it brings along (see app/electron-builder.yml). */
const project = app.isPackaged ? process.resourcesPath : join(app.getAppPath(), '..')
const windows = process.platform === 'win32'

export const server = testSettings.server ?? 'syncplay.pl:8997'
export const knownHost = testSettings.knownHost ?? 'example.com'
/** Only an installed Sofa asks for a newer one. */
export const newestSofa =
  testSettings.newestSofa ?? (app.isPackaged ? 'https://api.github.com/repos/Dakrataz/sofa/releases/latest' : null)

/** The language of the computer, or the closest one that Sofa speaks. Ask once Electron is ready. */
export const language = (): Language => testSettings.language ?? languageOf(app.getPreferredSystemLanguages())

export const sleepAfter = testSettings.sleepAfter ?? 180
export const second = testSettings.second ?? 1000

export const folders = {
  logs: join(app.getPath('userData'), 'logs'),
  syncplay: join(app.getPath('userData'), 'syncplay'),
  shaders: join(app.getPath('userData'), 'shaders'),
}

export const bridgeCommand = (): string[] =>
  testSettings.bridge ??
  (app.isPackaged ? [join(project, 'bridge', windows ? 'sofa-bridge.exe' : 'sofa-bridge')] : [
    windows ? join(project, '.venv', 'Scripts', 'python.exe') : join(project, '.venv', 'bin', 'python'),
    join(project, 'bridge', 'sofa_bridge.py'),
  ])

/** mpv and its first arguments, or null when it is not on this computer. Looks again each time. */
export function findMpv(): string[] | null {
  if (testSettings.mpv) return testSettings.mpv.length ? testSettings.mpv : null
  const name = windows ? 'mpv.exe' : 'mpv'
  const programs = process.env['ProgramFiles'] ?? 'C:\\Program Files'
  const places = [
    join(project, 'mpv'),
    ...(windows ? [join(programs, 'MPV Player'), join(programs, 'mpv')] : []),
    ...(process.env['PATH'] ?? '').split(delimiter).filter(Boolean),
  ]
  const found = places.map((place) => join(place, name)).find((path) => existsSync(path))
  return found ? [found] : null
}

/** Our mpv settings, fonts and the script that draws on top of the film. mpv only reads in here. */
export const filmFolder = join(project, 'film')

/** Only what depends on this computer. Everything else is in film/mpv.conf. */
export const mpvArgs = (): string[] => [
  `--gpu-shader-cache-dir=${folders.shaders}`,
  `--log-file=${join(folders.logs, 'mpv.log')}`,
  ...(testSettings.mpvArgs ?? []),
]
