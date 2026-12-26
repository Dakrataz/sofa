/** The log file, for the moments when "something went wrong" is not enough. */
import { createWriteStream, existsSync, mkdirSync, renameSync, statSync, type WriteStream } from 'node:fs'
import { join } from 'node:path'
import { folders } from './settings.ts'

const MAX_SIZE = 2_000_000
let file: WriteStream | null = null

function open(): WriteStream {
  mkdirSync(folders.logs, { recursive: true })
  const path = join(folders.logs, 'sofa.log')
  if (existsSync(path) && statSync(path).size > MAX_SIZE) renameSync(path, join(folders.logs, 'sofa.old.log'))
  const stream = createWriteStream(path, { flags: 'a' })
  stream.on('error', () => {}) // a full disk must not stop the film
  return stream
}

/** Resolves once everything so far is in the file. */
export const written = (): Promise<void> =>
  new Promise((resolve) => {
    file ??= open()
    file.write('', () => resolve())
  })

export function log(from: 'app' | 'bridge' | 'syncplay' | 'problem', text: string): void {
  file ??= open()
  file.write(`${new Date().toISOString()} ${from.padEnd(8)} ${text.trimEnd()}\n`)
}
