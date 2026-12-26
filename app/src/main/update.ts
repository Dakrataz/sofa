/** Asks GitHub once per start whether there is a newer Sofa. No answer is no problem: then nobody hears about it. */
import { app, net, shell } from 'electron'
import { isNewer, tidyVersion } from '../shared/versions.ts'
import { log } from './log.ts'
import { newestSofa } from './settings.ts'

const DOWNLOAD = 'https://github.com/Dakrataz/sofa/releases/latest'
const PATIENCE = 10_000

async function ask(): Promise<string | null> {
  if (!newestSofa) return null
  try {
    const answer = await net.fetch(newestSofa, { signal: AbortSignal.timeout(PATIENCE), credentials: 'omit' })
    if (!answer.ok) throw new Error(`answer ${answer.status}`)
    const newest = tidyVersion(((await answer.json()) as { tag_name?: unknown } | null)?.tag_name)
    return isNewer(newest, app.getVersion()) ? newest : null
  } catch (e) {
    log('app', `could not ask for a new version: ${String(e)}`)
    return null
  }
}

let asked: Promise<string | null> | null = null

/** The number of the newer version, or null */
export const newerSofa = (): Promise<string | null> => (asked ??= ask())

/** Always our own page, never an address from the answer. */
export const openDownload = (): void => void shell.openExternal(DOWNLOAD).catch((e: unknown) => log('problem', String(e)))
