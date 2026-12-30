/** Starts one bridge and talks to it. */
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { createInterface } from 'node:readline'
import type { Readable } from 'node:stream'
import type { Profile } from '../shared/types.ts'
import { log } from './log.ts'
import { readEvent, type BridgeCommand, type BridgeEvent } from './protocol.ts'
import { bridgeCommand, filmFolder, findMpv, folders, mpvArgs, server } from './settings.ts'

export interface Bridge {
  send(command: BridgeCommand): void
  /** Says goodbye to the others, closes the film and ends. Nothing is reported any more after this. */
  stop(): Promise<void>
}

const PATIENCE = 3_000

/** A pipe that breaks ends the lines, nothing more: "close" tells the rest. The reader reports the error once more. */
function lines(from: Readable, onLine: (line: string) => void): void {
  from.on('error', () => {})
  createInterface({ input: from }).on('error', () => {}).on('line', onLine)
}

export function startBridge(profile: Profile, film: string, onEvent: (e: BridgeEvent) => void, onEnd: () => void): Bridge {
  for (const folder of Object.values(folders)) mkdirSync(folder, { recursive: true })
  const [program = '', ...first] = bridgeCommand()
  const args = [
    ...first,
    ...['--config-dir', folders.syncplay, `--name=${profile.name}`],
    ...(profile.solo ? ['--solo'] : ['--host', server, `--room=${profile.room}`]),
    // Without mpv the bridge still starts, and reports it in its own words
    ...['--mpv', findMpv()?.[0] ?? 'mpv', '--file', film, '--film-folder', filmFolder, '--hidden'],
    ...mpvArgs().map((arg) => `--mpv-arg=${arg}`),
  ]
  log('app', `starting the bridge${profile.solo ? ', alone' : ''}: ${program} ${first.join(' ')}`)
  const child = spawn(program, args, { windowsHide: true })
  let listening = true

  const ended = new Promise<void>((resolve) => {
    const finish = (how: string): void => {
      log('app', `the bridge ended (${how})`)
      resolve()
      if (listening) onEnd()
      listening = false
    }
    child.once('error', (e) => finish(e.message))
    // "close" comes after the last line was read, "exit" may come before it
    child.once('close', (code, signal) => finish(String(code ?? signal)))
  })

  lines(child.stdout, (line) => {
    const event = readEvent(line)
    if (!event) return log('bridge', `not an event: ${line}`)
    // Nobody finds out who said "enough for today", not even in here
    const secret = event.event === 'signal' && event.kind === 'vote'
    if (event.event !== 'playback' && event.event !== 'users' && !secret) log('bridge', line)
    if (listening) onEvent(event)
  })
  lines(child.stderr, (line) => log('syncplay', line))
  child.stdin.on('error', () => {}) // it ended a moment ago, "close" tells the rest

  const send = (command: BridgeCommand): void => {
    if (child.stdin.writable) child.stdin.write(`${JSON.stringify(command)}\n`)
  }
  return {
    send,
    async stop() {
      listening = false
      send({ cmd: 'quit' })
      const tooLong = setTimeout(() => child.kill(), PATIENCE)
      await ended
      clearTimeout(tooLong)
    },
  }
}
