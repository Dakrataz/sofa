/**
 * Speaks the bridge's language (bridge/PROTOCOL.md) without Syncplay and mpv, so the whole app can be tested in
 * seconds. Fake bridges in the same room find each other through a small server that the test runs.
 * SOFA_FAKE is the port of that server.
 */
import { connect } from 'node:net'
import { basename } from 'node:path'
import { createInterface } from 'node:readline'

const arg = (name) => {
  const at = process.argv.findIndex((a) => a === `--${name}` || a.startsWith(`--${name}=`))
  if (at < 0) return null
  return process.argv[at].includes('=') ? process.argv[at].slice(name.length + 3) : process.argv[at + 1]
}
const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`)
const socket = connect(Number(process.env['SOFA_FAKE']), '127.0.0.1')
const tell = (message) => socket.write(`${JSON.stringify(message)}\n`)

emit({ event: 'started', protocol: 1 })
tell({ join: arg('name'), room: arg('room'), file: basename(arg('file')), args: process.argv.slice(2) })
const room = createInterface({ input: socket })
room.on('error', () => {})
room.on('line', (line) => {
  const message = JSON.parse(line)
  if (message.exit !== undefined) process.exit(message.exit)
  emit(message)
})
socket.on('error', () => process.exit(1))
socket.on('close', () => process.exit(0))

const input = createInterface({ input: process.stdin })
input.on('line', (line) => tell({ command: JSON.parse(line) }))
input.on('close', () => tell({ command: { cmd: 'quit' } }))
