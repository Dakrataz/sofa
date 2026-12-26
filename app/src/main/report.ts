/** Writes the report from shared/report.ts to the downloads, and shows it in its folder. */
import { readFileSync, writeFileSync } from 'node:fs'
import { cpus, release, totalmem } from 'node:os'
import { join } from 'node:path'
import { app, screen, shell } from 'electron'
import { report } from '../shared/report.ts'
import type { Language } from '../shared/types.ts'
import { log, written } from './log.ts'
import { folders } from './settings.ts'

const SYSTEMS: Partial<Record<NodeJS.Platform, string>> = { win32: 'Windows', linux: 'Linux', darwin: 'macOS' }

function read(name: string): string {
  try {
    return readFileSync(join(folders.logs, name), 'utf8')
  } catch {
    return '' // there was no film yet
  }
}

export async function saveReport(light: boolean, language: Language): Promise<boolean> {
  try {
    await written()
    const text = report(
      {
        version: app.getVersion(),
        // Only the numbers. On Linux the rest can be the name somebody gave their own kernel
        system: `${SYSTEMS[process.platform] ?? 'another system'} ${/^[\d.]+/.exec(release())?.[0] ?? ''}`,
        threads: cpus().length,
        memory: Math.round(totalmem() / 2 ** 30),
        screens: screen.getAllDisplays().map((d) => `${Math.round(d.size.width * d.scaleFactor)}x${Math.round(d.size.height * d.scaleFactor)} at ${Math.round(d.scaleFactor * 100)}%`),
        light,
        language,
      },
      `${read('sofa.old.log')}\n${read('sofa.log')}`,
      read('mpv.log'),
    )
    const time = new Date().toISOString().slice(0, 19).replace('T', '-').replaceAll(':', '')
    const path = join(app.getPath('downloads'), `Sofa-report-${time}.txt`)
    writeFileSync(path, text)
    shell.showItemInFolder(path)
    return true
  } catch (e) {
    log('problem', `could not save the report: ${String(e)}`)
    return false
  }
}
