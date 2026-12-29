/**
 * Links such as sofa://room/cozy-otter-7k3f9, from the page in docs/. They only say which room, and never let anybody in.
 * Windows: the installer registers them (installer/links.nsh). Linux: the .deb does (protocols in electron-builder.yml).
 */
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { readLink } from '../shared/rooms.ts'

/** What a browser starts Sofa with */
export const roomIn = (args: readonly string[]): string | null => args.map(readLink).find((room) => room !== null) ?? null

const FILE = 'sofa-appimage.desktop'
const KIND = 'x-scheme-handler/sofa'

/** What Linux has to know about a Sofa that is only one file. TryExec: once that file is gone, this does not count any more. */
export function desktopFile(program: string): string {
  const value = (text: string): string => text.replaceAll('\\', '\\\\')
  const quoted = `"${program.replace(/["`$\\]/g, '\\$&')}"`
  // The xdg-open of small desktops such as i3 does not understand quotes, so only use them when there is no other way
  // And others look for a program called "100%%" before they read that as "100%". They do find "env", which starts the rest
  const command = /^[\w./+@:,=-]+$/.test(program) ? program : program.includes('%') ? `env ${quoted.replaceAll('%', '%%')}` : quoted
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Name=Sofa',
    `Exec=${value(command)} %u`,
    `TryExec=${value(program)}`,
    'NoDisplay=true',
    `MimeType=${KIND};`,
    '',
  ].join('\n')
}

/** Nobody installs an AppImage, so it introduces itself when it starts. It may lie somewhere else each time. */
export async function introduceAppImage(program = process.env['APPIMAGE']): Promise<void> {
  if (process.platform !== 'linux' || !program || /[\r\n]/.test(program)) return
  const folder = join(process.env['XDG_DATA_HOME'] || join(homedir(), '.local/share'), 'applications')
  const path = join(folder, FILE)
  const text = desktopFile(program)
  // Without the libraries of the AppImage. They are for Sofa, not for the tools of this computer
  const env = { ...process.env, LD_LIBRARY_PATH: undefined }
  const run = (tool: string, ...args: string[]): Promise<{ stdout: string }> => promisify(execFile)(tool, args, { timeout: 10_000, env })
  if (existsSync(path) && readFileSync(path, 'utf8') === text) return
  mkdirSync(folder, { recursive: true })
  writeFileSync(path, text)
  // Not every Linux has this one. The next one is enough for most
  await run('update-desktop-database', folder).catch(() => {})
  // Is there an installed Sofa too? Then the links belong to that one
  const { stdout } = await run('xdg-mime', 'query', 'default', KIND)
  if (!stdout.trim()) await run('xdg-mime', 'default', FILE, KIND)
}
