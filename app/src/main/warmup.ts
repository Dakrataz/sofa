/**
 * The first time a computer shows a kind of film in a certain size, mpv prepares small programs for the graphics card.
 * That freezes the film for one or two seconds, and this friend stays behind the others. mpv keeps the result in a
 * folder, so we let it play one silent second in a window that nobody can see, right after a video was picked.
 * It has to be the exact size of the screen, and really play: a still picture uses other programs.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { BrowserWindow, type Display } from 'electron'
import { log } from './log.ts'
import { filmFolder, findMpv, folders, mpvArgs } from './settings.ts'

const PATIENCE = 20_000

let running: { mpv: ChildProcess; stage: BrowserWindow } | null = null
let done = ''

export function stopWarmUp(): void {
  running?.mpv.kill()
  if (running && !running.stage.isDestroyed()) running.stage.destroy()
  running = null
}

export function warmUp(film: string, display: Display, light: boolean): void {
  const key = `${film}|${display.id}|${display.bounds.width}x${display.bounds.height}|${light}`
  const mpv = findMpv()
  // Not tried on Linux yet. Without it everything works, the first film just starts less smoothly.
  if (process.platform !== 'win32' || !mpv || key === done) return
  stopWarmUp()
  done = key
  for (const folder of [folders.shaders, folders.logs]) mkdirSync(folder, { recursive: true })

  const stage = new BrowserWindow({
    ...display.bounds,
    show: false,
    frame: false,
    opacity: 0,
    focusable: false,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    enableLargerThanScreen: true,
  })
  stage.setIgnoreMouseEvents(true)
  stage.setBounds(display.bounds)
  stage.showInactive()
  const handle = stage.getNativeWindowHandle()
  const id = handle.length === 8 ? handle.readBigUInt64LE() : handle.readUInt32LE()

  const [program = '', ...first] = mpv
  // The log file belongs to the real film
  const args = [...first, `--config-dir=${filmFolder}`, '--load-scripts=no', ...mpvArgs().filter((arg) => !arg.startsWith('--log-file='))]
  const child = spawn(program, [...args, ...(light ? ['--profile=light'] : []), `--wid=${id}`, '--ao=null', '--frames=24', '--', film], { stdio: 'ignore' })
  const mine = { mpv: child, stage }
  running = mine
  const tooLong = setTimeout(() => child.kill(), PATIENCE)
  const finish = (how: string): void => {
    clearTimeout(tooLong)
    log('app', `warm-up for ${display.bounds.width}x${display.bounds.height}${light ? ', light' : ''}: ${how}`)
    if (running === mine) stopWarmUp()
  }
  child.once('error', (e) => finish(e.message))
  child.once('close', (code) => finish(`ended (${code})`))
}
