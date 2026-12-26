/** Files that really exist, because Sofa looks for the next episode in the folder. The fake mpv never opens them. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const nameOf = (episode: number): string => `Harbour of Paper Birds - 0${episode} (2160p).mkv`

export function episodes(...numbers: number[]): { path: (episode: number) => string; remove: () => void } {
  const folder = mkdtempSync(join(tmpdir(), 'sofa-films-'))
  for (const n of numbers) writeFileSync(join(folder, nameOf(n)), '')
  return { path: (n) => join(folder, nameOf(n)), remove: () => rmSync(folder, { recursive: true, force: true }) }
}
