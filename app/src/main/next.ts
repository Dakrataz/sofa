/** Looks for the next episode, only by the names of the files next to this one. */
import { readdir } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { nextEpisode } from '../shared/film.ts'

export async function findNext(path: string): Promise<string | null> {
  try {
    const found = nextEpisode(basename(path), await readdir(dirname(path)))
    return found && join(dirname(path), found)
  } catch {
    return null // the drive is gone
  }
}
