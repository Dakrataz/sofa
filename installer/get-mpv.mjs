/** Puts the official mpv for Windows into the folder "mpv". Always the same one, checked by its fingerprint. */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const VERSION = 'v0.42.0'
const FILE = `mpv-${VERSION}-x86_64-w64-mingw32-full.zip`
const SHA256 = 'c7d4ff6a67dd33659f71d81efa56335fea2213c7522fd67235f3abf0d9ea1dbd'
const URL = `https://github.com/mpv-player/mpv/releases/download/${VERSION}/${FILE}`

const folder = join(import.meta.dirname, '..', 'mpv')
const note = join(folder, 'version.txt')

if (existsSync(join(folder, 'mpv.exe')) && existsSync(note) && readFileSync(note, 'utf8') === SHA256) {
  console.log(`mpv ${VERSION} is there`)
} else {
  console.log(`downloading ${URL}`)
  const answer = await fetch(URL)
  if (!answer.ok) throw new Error(`GitHub answers ${answer.status}`)
  const zip = Buffer.from(await answer.arrayBuffer())
  const found = createHash('sha256').update(zip).digest('hex')
  if (found !== SHA256) throw new Error(`this is not the file we know: ${found}`)
  rmSync(folder, { recursive: true, force: true })
  mkdirSync(folder)
  const path = join(folder, 'mpv.zip')
  writeFileSync(path, zip)
  // Windows' own tar can read zip files. The one from Git can't.
  execFileSync(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', path, '-C', folder])
  rmSync(path)
  writeFileSync(note, SHA256)
  console.log(`mpv ${VERSION} is ready`)
}
