/** The other end of fake-bridge.mjs: a room that behaves like Syncplay does, as far as the app can see. */
import { createServer, type AddressInfo, type Socket } from 'node:net'
import { createInterface } from 'node:readline'
import type { BridgeCommand, BridgeEvent, BridgeUser } from '../../src/main/protocol.ts'

export class Member {
  name = ''
  room = ''
  file: string | null = null
  duration = 1420
  ready = false
  args: string[] = []
  commands: BridgeCommand[] = []
  #socket: Socket | null

  constructor(socket: Socket | null) {
    this.#socket = socket
  }
  send(event: BridgeEvent | { exit: number }): void {
    this.#socket?.write(`${JSON.stringify(event)}\n`)
  }
  sent(cmd: BridgeCommand['cmd']): BridgeCommand[] {
    return this.commands.filter((c) => c.cmd === cmd)
  }
}

export class FakeRoom {
  members: Member[] = []
  position = 0
  paused = true
  /** what the server does with a new connection */
  online = true
  /** "file name" → seconds */
  durations: Record<string, number> = {}
  #server = createServer((socket) => this.#welcome(socket))

  async open(): Promise<number> {
    await new Promise<void>((resolve) => this.#server.listen(0, '127.0.0.1', resolve))
    return (this.#server.address() as AddressInfo).port
  }
  close(): void {
    this.#server.close()
    for (const m of this.members) m.send({ exit: 0 })
  }

  /** a friend without an app */
  friend(name: string, file: string | null, ready = false): Member {
    const m = new Member(null)
    Object.assign(m, { name: this.#freeName(name), file, ready })
    this.members.push(m)
    this.update()
    return m
  }
  signal(from: Member, kind: string, data: unknown = null): void {
    for (const m of this.members) m.send({ event: 'signal', from: from.name, me: m === from, kind, data })
  }
  update(): void {
    for (const me of this.members) {
      const users = this.members.map((u): BridgeUser => {
        const file = u.file === null ? null : { name: u.file, duration: this.#length(u) }
        const sameFile = file && me.file ? file.name === me.file && Math.abs(file.duration - this.#length(me)) < 2.5 : null
        return { name: u.name, me: u === me, ready: u.ready, file, sameFile }
      })
      me.send({ event: 'users', users })
    }
  }
  play(paused: boolean, position = this.position): void {
    this.paused = paused
    this.position = position
    for (const m of this.members) m.send({ event: 'playback', paused, position })
  }
  gone(who: Member, reason: 'left' | 'lost'): void {
    this.members = this.members.filter((m) => m !== who)
    for (const m of this.members) m.send({ event: 'user_gone', name: who.name, reason })
    this.update()
    this.play(true)
  }

  #length = (m: Member): number => (m.file && this.durations[m.file]) || m.duration

  /** the server renames the second "Alex" to "Alex_" */
  #freeName(name: string): string {
    return this.members.some((m) => m.name === name) ? this.#freeName(`${name}_`) : name
  }
  #loaded(me: Member): void {
    setTimeout(() => {
      this.update()
      me.send({ event: 'player_ready' })
      me.send({ event: 'playback', paused: this.paused, position: this.position })
    }, 150)
  }

  #welcome(socket: Socket): void {
    const me = new Member(socket)
    socket.on('error', () => {})
    socket.on('close', () => {
      if (this.members.includes(me)) this.gone(me, 'lost')
    })
    const lines = createInterface({ input: socket })
    lines.on('error', () => {}) // it reports the socket's error once more
    lines.on('line', (line) => {
      const message = JSON.parse(line) as { join?: string; file: string; room: string; args: string[]; command: BridgeCommand }
      if (message.join !== undefined) {
        if (!this.online) return me.send({ event: 'error', code: 'server_unreachable' })
        Object.assign(me, { name: this.#freeName(message.join), file: message.file, room: message.room, args: message.args })
        this.members.push(me)
        me.send({ event: 'connection', online: true })
        this.update()
        this.#loaded(me)
        return
      }
      const c = message.command
      me.commands.push(c)
      if (c.cmd === 'ready') me.ready = c.value
      if (c.cmd === 'ready') this.update()
      if (c.cmd === 'signal') this.signal(me, c.kind, c.data)
      if (c.cmd === 'play') this.play(false)
      if (c.cmd === 'pause') this.play(true)
      if (c.cmd === 'seek') this.play(this.paused, c.position)
      if (c.cmd === 'load') {
        me.file = c.file.replace(/^.*[\\/]/, '')
        if (c.from_start) this.play(true, 0)
        this.#loaded(me)
      }
      if (c.cmd === 'quit') {
        this.gone(me, 'left')
        me.send({ exit: 0 })
      }
    })
  }
}
