import { execFileSync, spawn } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { connect, createServer, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test as base, type Page } from '@playwright/test'
import { openSofa, type Sofa } from '../app/sofa.ts'

const project = join(import.meta.dirname, '../../..')
const python = process.platform === 'win32' ? join(project, '.venv/Scripts/python.exe') : join(project, '.venv/bin/python')
const windowsOnly = process.platform === 'win32'

/** A small film with its own picture, made once. Chapters: title, start, end */
function film(name: string, seconds: number, chapters: [string, number, number][] = []): string {
  const path = join(project, 'test', name)
  if (!existsSync(path)) {
    const source = ['-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=24', '-f', 'lavfi', '-i', 'sine']
    const list = join(tmpdir(), `sofa-chapters-${process.pid}.txt`)
    if (chapters.length > 0) {
      writeFileSync(list, [';FFMETADATA1', ...chapters.map(([title, from, to]) => `[CHAPTER]\nTIMEBASE=1/1\nSTART=${from}\nEND=${to}\ntitle=${title}`)].join('\n'))
      source.push('-i', list, '-map', '0:v', '-map', '1:a', '-map_metadata', '2')
    }
    try {
      execFileSync('ffmpeg', ['-v', 'error', ...source, '-t', String(seconds), '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', path], { timeout: 60_000 })
    } catch (e) {
      rmSync(path, { force: true }) // never leave half a film for the next test
      throw e
    } finally {
      rmSync(list, { force: true })
    }
  }
  return path
}

interface Film {
  time: number
  paused: boolean
  fullscreen: boolean
  muted: boolean
  taskbar: boolean
  minimized: boolean
  rect: [number, number, number, number]
}

const test = base.extend<{ open: (name: string, settings?: Record<string, unknown>, folder?: string) => Promise<Sofa>; tag: string }>({
  tag: async ({}, use) => use(`T${process.pid}${Date.now() % 100_000}`),
  open: async ({ tag }, use, info) => {
    const opened: Sofa[] = []
    const folders: string[] = []
    const start = Date.now()
    await use(async (name, settings = {}, folder = mkdtempSync(join(tmpdir(), 'sofa-real-'))) => {
      folders.push(folder)
      const title = `--title=${tag}-${name}|\${=time-pos}|\${pause}|\${fullscreen}|\${mute}|\${show-in-taskbar}`
      const sofa = await openSofa({ settings: { mpvArgs: [title, '--volume=0'], ...settings } }, folder)
      opened.push(sofa)
      return sofa
    })
    // The clicks of the test don't count for this, only a real hand. It can lose clicks, or leave the full screen
    const idle = await opened.at(-1)?.app.evaluate(({ powerMonitor }) => powerMonitor.getSystemIdleTime()).catch(() => null)
    if (typeof idle === 'number' && idle < (Date.now() - start) / 1000) console.log(`NOT ALONE: somebody used mouse or keys ${idle} s before the end of "${info.title}"`)
    await Promise.all(opened.map((s) => s.app.close().catch(() => {})))
    if (info.status !== info.expectedStatus) for (const [i, folder] of folders.entries()) cpSync(join(folder, 'logs'), info.outputPath(`logs-${i}`), { recursive: true })
    for (const folder of folders) rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  },
})

function films(tag: string, ...more: string[]): Record<string, Film> {
  const list = JSON.parse(execFileSync(python, [join(import.meta.dirname, 'windows.py'), tag, ...more], { encoding: 'utf8' })) as {
    title: string
    rect: Film['rect']
    minimized: boolean
  }[]
  return Object.fromEntries(
    list.map(({ title, rect, minimized }) => {
      const [name = '', time, paused, fullscreen, muted, taskbar] = title.split('|')
      const yes = (v?: string): boolean => v === 'yes'
      return [name.split('-')[1], { time: Number(time), paused: yes(paused), fullscreen: yes(fullscreen), muted: yes(muted), taskbar: yes(taskbar), minimized, rect }]
    }),
  )
}

async function server(port: number): Promise<() => void> {
  const child = spawn(python, [join(project, 'vendor/syncplay/syncplayServer.py'), '--port', String(port), '--ipv4-only'], { stdio: 'ignore' })
  const answers = (): Promise<boolean> =>
    new Promise((resolve) => {
      const socket = connect(port, '127.0.0.1', () => (socket.destroy(), resolve(true)))
      socket.on('error', () => resolve(false))
    })
  await expect.poll(answers).toBe(true)
  return () => child.kill()
}

/** A network cable that can be pulled: nothing gets through any more, and nobody is told. */
async function cable(to: number): Promise<{ port: number; pull: () => void; plugIn: () => void }> {
  let pulled = false
  const old = new Set<Socket>()
  const relay = createServer((near) => {
    if (pulled) return near.destroy()
    const far = connect(to, '127.0.0.1')
    for (const [from, other] of [[near, far], [far, near]] as const) {
      old.add(from)
      from.on('data', (data) => dead.has(from) || other.write(data))
      from.on('close', () => dead.has(from) || other.destroy())
      from.on('error', () => {})
    }
  })
  const dead = new Set<Socket>()
  await new Promise<void>((resolve) => relay.listen(0, '127.0.0.1', resolve))
  relay.unref()
  return {
    port: (relay.address() as { port: number }).port,
    pull: () => {
      pulled = true
      for (const socket of old) dead.add(socket)
    },
    plugIn: () => {
      pulled = false
    },
  }
}

const press = (page: Page, name: string): Promise<void> => page.getByRole('button', { name }).click()
const seat = (page: Page, name: string): ReturnType<Page['locator']> => page.getByRole('listitem').filter({ hasText: name })

test('two apps, from the start screen to a synced film and on to the next episode', async ({ open, tag }) => {
  test.skip(!windowsOnly, 'looks at the film windows with Windows functions')
  const one = film('Paper Birds - 01.mkv', 16)
  film('Paper Birds - 02.mkv', 40)
  const port = 19300 + (process.pid % 500)
  const stop = await server(port)
  try {
    const settings = { server: `127.0.0.1:${port}` }
    const [a, b] = await Promise.all([open('Alex', settings), open('Mia', settings)])
    // Each app on its own screen, if there are two
    const screens = await a.app.evaluate(({ screen }) => screen.getAllDisplays().map((d) => ({ ...d.bounds, real: screen.dipToScreenRect(null, d.bounds) })))
    for (const [i, sofa] of [a, b].entries()) {
      const s = screens[i % screens.length]
      await sofa.app.evaluate(({ BrowserWindow }, at) => BrowserWindow.getAllWindows().find((w) => w.isFocusable())?.setBounds({ ...at, width: 900, height: 640 }), { x: (s?.x ?? 0) + 60, y: (s?.y ?? 0) + 60 })
    }
    // Mia's computer is slow. That must not matter for watching together
    await press(b.page, 'Settings')
    await b.page.getByRole('switch', { name: 'Help a slow computer' }).click()
    await b.page.keyboard.press('Escape')
    await Promise.all([a.sit('Alex', 'friday-anime', one), b.sit('Mia', 'friday-anime', one)])
    for (const { page } of [a, b]) for (const name of ['Alex', 'Mia']) await expect(seat(page, name)).toContainText('Not ready yet')

    // Hidden: silent, minimized, not in the taskbar
    await expect.poll(() => Object.keys(films(tag)).sort()).toEqual(['Alex', 'Mia'])
    for (const f of Object.values(films(tag))) expect(f).toMatchObject({ paused: true, muted: true, minimized: true, taskbar: false, fullscreen: false })

    // Real people need longer than this until everybody is ready
    for (const { folder } of [a, b]) await expect.poll(() => readFileSync(join(folder, 'logs/sofa.log'), 'utf8')).toContain('warm-up for')
    for (const { page } of [a, b]) await press(page, 'I am ready')
    await press(a.page, 'Start for everyone')
    for (const { page } of [a, b]) await expect(page.locator('.count')).toHaveText(/[321]/)
    for (const { page } of [a, b]) await expect(page.getByRole('button', { name: 'Show the film' })).toBeVisible()
    await a.page.waitForTimeout(4000)
    const now = films(tag)
    console.log('while playing:', JSON.stringify(now))
    for (const [i, name] of ['Alex', 'Mia'].entries()) {
      expect(now[name]).toMatchObject({ paused: false, muted: false, minimized: false, taskbar: true, fullscreen: true })
      const r = screens[i % screens.length]?.real
      if (r) expect(now[name]?.rect).toEqual([r.x, r.y, r.x + r.width, r.y + r.height])
    }
    expect(now['Alex']?.time).toBeGreaterThan(1.5)
    expect(Math.abs((now['Alex']?.time ?? 0) - (now['Mia']?.time ?? 99))).toBeLessThan(0.5)

    const light = (sofa: Sofa): boolean[] => [["mpv.log", "Applying profile 'light'"], ['sofa.log', ', light: ended (0)']].map(([file = '', words = '']) => readFileSync(join(sofa.folder, 'logs', file), 'utf8').includes(words))
    expect([light(a), light(b)]).toEqual([[false, false], [true, true]])

    // The end: everybody is back on the sofa, and nobody hears that the film is still running
    for (const { page } of [a, b]) await expect(page.getByText('That was it! What is next?')).toBeVisible()
    await a.page.waitForTimeout(1500)
    for (const { page } of [a, b]) await expect(page.getByText('Episode 2 is ready. Nobody sees what you pick.')).toBeVisible()
    for (const f of Object.values(films(tag))) expect(f).toMatchObject({ paused: true, muted: true, minimized: true, taskbar: false })

    // The next episode, from the beginning
    await press(a.page, 'One more')
    await expect(a.page.getByText('Waiting for the others')).toBeVisible()
    await press(b.page, 'One more')
    for (const { page } of [a, b]) await expect(page.getByRole('button', { name: 'Start for everyone' })).toBeEnabled()
    for (const { folder } of [a, b]) for (const log of ['sofa.log', 'mpv.log']) expect(readFileSync(join(folder, 'logs', log), 'utf8'), 'nobody finds out who picked what').not.toMatch(/\bvote\b/)
    await press(b.page, 'Start for everyone')
    for (const { page } of [a, b]) await expect(page.getByRole('button', { name: 'Show the film' })).toBeVisible()
    await a.page.waitForTimeout(3000)
    const next = films(tag)
    console.log('next episode:', JSON.stringify(next))
    for (const name of ['Alex', 'Mia']) {
      expect(next[name]).toMatchObject({ paused: false, muted: false, fullscreen: true })
      expect(next[name]?.time).toBeGreaterThan(0.5)
      expect(next[name]?.time).toBeLessThan(6)
    }

    // Alex closes the film with the X
    films(`${tag}-Alex`, 'close')
    await expect(a.page.getByText('You closed the film. It is stopped for everyone.')).toBeVisible()
    await expect(b.page.getByText('Alex left.')).toBeVisible()
    await expect.poll(() => films(tag)['Mia']?.paused).toBe(true)
    const spot = films(tag)['Mia']?.time ?? 0
    expect(spot).toBeGreaterThan(2)
    // and comes back in, to the same spot, without moving the film for Mia
    await expect(a.page.getByRole('button', { name: 'Join the film' })).toBeEnabled()
    await press(a.page, 'Join the film')
    await expect.poll(() => films(tag)['Alex']?.fullscreen).toBe(true)
    const both = films(tag)
    console.log('after coming back:', JSON.stringify(both))
    for (const name of ['Alex', 'Mia']) {
      expect(both[name]?.paused).toBe(true)
      expect(Math.abs((both[name]?.time ?? 0) - spot)).toBeLessThan(0.5)
    }

    // Quitting leaves nothing behind
    await Promise.all([a.app.close(), b.app.close()])
    await expect.poll(() => Object.keys(films(tag))).toEqual([])
  } finally {
    stop()
  }
})

test('two apps, on top of the film: buttons, cards, a pulled cable, and the next day', async ({ open, tag }) => {
  test.skip(!windowsOnly, 'presses the buttons with Windows functions')
  const long = film('Paper Birds - 03.mkv', 180)
  const port = 19900 + (process.pid % 90)
  const stop = await server(port)
  try {
    const line = await cable(port)
    const [a, b] = await Promise.all([open('Alex', { server: `127.0.0.1:${port}` }), open('Mia', { server: `127.0.0.1:${line.port}` })])
    await Promise.all([a.sit('Alex', 'friday-anime', long), b.sit('Mia', 'friday-anime', long)])
    for (const { page } of [a, b]) for (const name of ['Alex', 'Mia']) await expect(seat(page, name)).toContainText('Not ready yet')
    for (const { folder } of [a, b]) await expect.poll(() => readFileSync(join(folder, 'logs/sofa.log'), 'utf8')).toContain('warm-up for')
    for (const { page } of [a, b]) await press(page, 'I am ready')
    await press(a.page, 'Start for everyone')
    for (const { page } of [a, b]) await expect(page.getByRole('button', { name: 'Show the film' })).toBeVisible()
    await expect.poll(() => films(tag)['Mia']?.time).toBeGreaterThan(1)

    const at = (who: string, x: string, y: string): void => void films(`${tag}-${who}`, 'press', x, y)
    const both = (): Film[] => Object.values(films(tag))
    const apart = (): number => Math.abs((films(tag)['Alex']?.time ?? 0) - (films(tag)['Mia']?.time ?? 99))
    const PLAY = ['M0', 'B43'] as const
    const MORE = ['M74', 'B43'] as const
    const FIRST_ON_CARD = ['M-180', 'B220'] as const

    // The film's own buttons work for everybody
    at('Mia', ...PLAY)
    await expect.poll(() => both().map((f) => f.paused)).toEqual([true, true])
    await a.page.waitForTimeout(800)
    for (let i = 0; i < 4; i++) {
      at('Alex', ...MORE)
      await a.page.waitForTimeout(300)
    }
    await expect.poll(() => films(tag)['Mia']?.time).toBeGreaterThan(40)
    expect(apart()).toBeLessThan(0.5)
    // Whoever did not pause can carry on, with the card
    at('Alex', ...FIRST_ON_CARD)
    await expect.poll(() => both().map((f) => f.paused)).toEqual([false, false])
    await a.page.waitForTimeout(1500)
    expect(apart()).toBeLessThan(0.5)

    // Writing. The letters must not press buttons ("m" is the sound, "f" the window)
    films(`${tag}-Mia`, 'keys', 'RETURN', 'F', 'M', 'SPACE', 'H', 'I', 'RETURN')
    await expect.poll(() => readFileSync(join(a.folder, 'logs/sofa.log'), 'utf8')).toContain('fm hi')
    expect(films(tag)['Mia']).toMatchObject({ fullscreen: true, muted: false, paused: false })

    // Somebody pulls the cable: both films stop
    line.pull()
    const pulled = Date.now()
    await expect.poll(() => both().map((f) => f.paused), { timeout: 25_000 }).toEqual([true, true])
    console.log(`both films stopped ${((Date.now() - pulled) / 1000).toFixed(1)} s after the cable was pulled`)
    await expect(a.page.getByText('Mia lost connection.')).toBeVisible()
    at('Mia', ...PLAY) // alone? No.
    await a.page.waitForTimeout(700)
    expect(films(tag)['Mia']?.paused).toBe(true)
    at('Alex', 'M59', 'B220') // Watch without Mia
    await expect.poll(() => films(tag)['Alex']?.paused).toBe(false)
    expect(films(tag)['Mia']?.paused).toBe(true)
    line.plugIn()
    await expect.poll(() => films(tag)['Mia']?.paused, { timeout: 30_000 }).toBe(false)
    await a.page.waitForTimeout(2500)
    console.log('after the cable:', JSON.stringify(films(tag)))
    expect(both().map((f) => f.paused)).toEqual([false, false])
    expect(apart()).toBeLessThan(0.5)

    // Back to the sofa, with the arrow. The buttons are hidden by now, a click on the picture shows them
    at('Alex', 'M0', 'T250')
    await a.page.waitForTimeout(400)
    expect(both().map((f) => f.paused)).toEqual([false, false])
    at('Alex', 'L53', 'T43')
    await expect(a.page.getByText('You closed the film. It is stopped for everyone.')).toBeVisible()
    await expect.poll(() => both().map((f) => f.paused)).toEqual([true, true])
    expect(films(tag)['Alex']).toMatchObject({ minimized: true, muted: true, taskbar: false })
    expect(films(tag)['Mia']).toMatchObject({ minimized: false, fullscreen: true })
    const spot = films(tag)['Mia']?.time ?? 0
    expect(spot).toBeGreaterThan(40)
    const folder = a.folder
    await Promise.all([a.app.close(), b.app.close()])
    await expect.poll(() => Object.keys(films(tag))).toEqual([])

    // The next day, alone in an empty room
    const next = await open('Alex', { server: `127.0.0.1:${port}` }, folder)
    await next.sit('Alex', 'friday-anime', long)
    await expect(next.page.getByRole('button', { name: 'Start from the beginning' })).toBeVisible()
    await expect.poll(() => Math.abs((films(tag)['Alex']?.time ?? 0) - spot)).toBeLessThan(6)
    console.log('stopped at', spot, 'and carries on at', films(tag)['Alex']?.time)
    await press(next.page, 'Start from the beginning')
    await expect.poll(() => films(tag)['Alex']?.time).toBeLessThan(0.5)
    expect(films(tag)['Alex']?.paused).toBe(true)
  } finally {
    stop()
  }
})

test('two apps carry on where they stopped, however they come back', async ({ open, tag }) => {
  test.skip(!windowsOnly, 'closes the films with Windows functions')
  const long = film('Paper Birds - 03.mkv', 180)
  const port = 19700 + (process.pid % 90)
  const stop = await server(port)
  try {
    const names = ['Alex', 'Mia']
    const settings = { server: `127.0.0.1:${port}` }
    const start = (folders: string[] = []): Promise<Sofa[]> =>
      Promise.all(names.map(async (name, i) => {
        const sofa = await open(name, settings, folders[i])
        await sofa.sit(name, 'friday-anime', long)
        return sofa
      }))
    const times = (): number[] => names.map((name) => films(tag)[name]?.time ?? -1)
    const waitsAt = async (spot: number): Promise<void> => {
      await expect.poll(() => Math.max(...times().map((time) => Math.abs(time - spot)))).toBeLessThan(2.5)
      await new Promise((done) => setTimeout(done, 1500)) // and stays there
      expect(Math.max(...times().map((time) => Math.abs(time - spot)))).toBeLessThan(2.5)
      for (const f of Object.values(films(tag))) expect(f.paused).toBe(true)
    }
    const first = await start()
    for (const { page } of first) for (const name of names) await expect(seat(page, name)).toContainText('Not ready yet')
    for (const { page } of first) await press(page, 'I am ready')
    await press(first[0]?.page as Page, 'Start for everyone')
    await expect.poll(() => Math.min(...times())).toBeGreaterThan(9) // not even half a minute

    // Both press Alt+F4 at the same moment
    const [spot = 0] = times()
    films(tag, 'close')
    for (const { page } of first) await expect(page.getByText('You closed the film. It is stopped for everyone.')).toBeVisible()
    for (const { page } of first) await expect(page.getByRole('button', { name: 'I am ready' })).toBeEnabled()
    await waitsAt(spot)

    // And now both close Sofa itself, and open it again together
    const folders = first.map((sofa) => sofa.folder)
    await Promise.all(first.map((sofa) => sofa.app.close()))
    await expect.poll(() => Object.keys(films(tag))).toEqual([])
    const second = await start(folders)
    for (const { page } of second) await expect(page.getByRole('button', { name: 'I am ready' })).toBeEnabled()
    await waitsAt(spot)
    console.log('stopped at', spot, 'and carries on at', JSON.stringify(times()))
  } finally {
    stop()
  }
})

test('two apps skip the opening, go back 15 seconds, and skip the ending', async ({ open, tag }) => {
  test.skip(!windowsOnly, 'presses the buttons with Windows functions')
  const long = film('Paper Birds - 08.mkv', 120, [['Opening', 0, 30], ['Part one', 30, 100], ['Ending', 100, 120]])
  const port = 19850 + (process.pid % 40)
  const stop = await server(port)
  try {
    const settings = { server: `127.0.0.1:${port}` }
    const [a, b] = await Promise.all([open('Alex', settings), open('Mia', { ...settings, language: 'de' })])
    await Promise.all([a.sit('Alex', 'friday-anime', long), b.sit('Mia', 'friday-anime', long)])
    await expect(a.page.getByText('Not ready yet')).toHaveCount(2)
    for (const { folder } of [a, b]) await expect.poll(() => readFileSync(join(folder, 'logs/sofa.log'), 'utf8')).toContain('warm-up for')
    await press(a.page, 'I am ready')
    await press(b.page, 'Ich bin bereit')
    await press(a.page, 'Start for everyone')
    await expect(b.page.getByRole('button', { name: 'Film zeigen' })).toBeVisible()
    await expect.poll(() => films(tag)['Mia']?.time).toBeGreaterThan(1)

    const at = (who: string, x: string, y: string): void => void films(`${tag}-${who}`, 'press', x, y)
    const times = (): number[] => ['Alex', 'Mia'].map((who) => films(tag)[who]?.time ?? 0)
    const paused = (): boolean[] => ['Alex', 'Mia'].map((who) => films(tag)[who]?.paused ?? false)
    const SKIP = ['L130', 'B186'] as const

    at('Alex', ...SKIP)
    await expect.poll(() => Math.min(...times())).toBeGreaterThan(30)
    await a.page.waitForTimeout(1500)
    const after = times()
    console.log('after the opening:', JSON.stringify(after))
    expect(Math.max(...after)).toBeLessThan(40)
    expect(Math.abs((after[0] ?? 0) - (after[1] ?? 99))).toBeLessThan(0.5)

    // "Wait, what happened?" The buttons may sleep by now, and a click on the picture wakes them
    at('Mia', 'M0', 'T250')
    await a.page.waitForTimeout(400)
    at('Mia', 'M0', 'B43')
    await expect.poll(paused).toEqual([true, true])
    await a.page.waitForTimeout(800)
    const [spot = 0] = times()
    at('Mia', 'M-119', 'B334')
    await expect.poll(() => Math.max(...times().map((time) => Math.abs(time - (spot - 15))))).toBeLessThan(0.6)
    console.log('stopped at', spot, 'and went back to', JSON.stringify(times()))
    await a.page.waitForTimeout(1000)
    expect(paused()).toEqual([true, true])
    at('Mia', 'M-151', 'B283') // 5 minute break
    for (const { folder } of [a, b]) await expect.poll(() => readFileSync(join(folder, 'logs/sofa.log'), 'utf8')).toMatch(/"kind": ?"break", ?"data": ?\["start", ?300\]/)
    await a.page.waitForTimeout(1500)
    expect(paused()).toEqual([true, true])
    at('Alex', 'M-180', 'B220') // carry on
    await expect.poll(paused).toEqual([false, false])

    // Into the ending, and out of it. It is the last chapter, so the episode is over
    at('Alex', 'R-200', 'B114')
    await expect.poll(() => Math.min(...times())).toBeGreaterThan(100)
    await a.page.waitForTimeout(800)
    at('Mia', ...SKIP)
    await expect(a.page.getByText('That was it! What is next?')).toBeVisible()
    await expect(b.page.getByText('Was kommt als Nächstes?')).toBeVisible()
    await expect.poll(() => Math.max(...times())).toBeLessThan(0.5)
    for (const f of Object.values(films(tag))) expect(f).toMatchObject({ paused: true, muted: true, minimized: true, taskbar: false })
    await expect(a.page.getByRole('button', { name: 'I am ready' })).toBeEnabled() // there is no episode 9
  } finally {
    stop()
  }
})

test('alone: no server, no internet, and the film just plays', async ({ open, tag }) => {
  test.skip(!windowsOnly, 'looks at the film windows with Windows functions')
  const one = film('Paper Birds - 01.mkv', 16)
  film('Paper Birds - 02.mkv', 40)
  const { page, choose, folder } = await open('Alex', { server: 'sofa-test.invalid:8997', knownHost: 'also-nothing.invalid' })
  const now = (): Film | undefined => films(tag)['Alex']
  await press(page, 'Just me')
  await choose(one)
  await press(page, 'Drop your video here')
  await expect(page.getByText('you need no internet')).toBeVisible()
  const pressed = Date.now()
  await press(page, 'Watch now')
  await expect(page.getByRole('button', { name: 'Show the film' })).toBeVisible()
  await expect.poll(() => now()?.time ?? 0, { intervals: [100] }).toBeGreaterThan(0.2)
  console.log(`alone: the film runs ${((Date.now() - pressed) / 1000).toFixed(1)} s after the click`)
  expect(now()).toMatchObject({ paused: false, muted: false, minimized: false, taskbar: true, fullscreen: true })

  // The end, the next one, and it opens by itself
  await expect(page.getByRole('heading', { name: 'One more?' })).toBeVisible()
  await press(page, 'One more')
  await expect(page.getByRole('button', { name: 'Show the film' })).toBeVisible()
  await expect.poll(() => now()?.time ?? 0).toBeGreaterThan(4)
  expect(now()).toMatchObject({ paused: false, fullscreen: true })

  // Closed with the X, and on again at the same spot
  const spot = now()?.time ?? 0
  films(`${tag}-Alex`, 'close')
  await expect(page.getByText('Your film waits for you here.')).toBeVisible()
  await press(page, 'Watch now')
  await expect.poll(() => now()?.paused).toBe(false)
  expect(Math.abs((now()?.time ?? 0) - spot)).toBeLessThan(5)

  const log = readFileSync(join(folder, 'logs/sofa.log'), 'utf8')
  expect(log).toContain('starting the bridge, alone')
  expect(log).not.toMatch(/\[problem\]|syncplay\.pl|sofa-test\.invalid/)
  await press(page, 'Back')
  await expect.poll(() => Object.keys(films(tag))).toEqual([])
})

test('Sofa crashes: the film goes too, nothing is left running', async ({ open, tag }) => {
  test.skip(!windowsOnly, 'looks at the film windows with Windows functions')
  const port = 19800 + (process.pid % 100)
  const stop = await server(port)
  try {
    const { app, page, sit } = await open('Alex', { server: `127.0.0.1:${port}` })
    await sit('Alex', 'friday-anime', film('Paper Birds - 02.mkv', 40))
    await expect(seat(page, 'Alex')).toContainText('Not ready yet')
    expect(Object.keys(films(tag))).toEqual(['Alex'])
    process.kill(await app.evaluate(() => process.pid), 'SIGKILL') // app.process() is only a shell on Windows
    await expect.poll(() => Object.keys(films(tag)), { timeout: 5_000 }).toEqual([])
  } finally {
    stop()
  }
})

test('the server is not reachable', async ({ open }) => {
  const { page, sit } = await open('Alex', { server: '127.0.0.1:9' })
  await sit('Alex', 'friday-anime', film('Paper Birds - 01.mkv', 16))
  await expect(page.getByRole('alertdialog', { name: 'Nobody answers' })).toBeVisible({ timeout: 40_000 })
})

test('no internet', async ({ open }) => {
  const { page, sit } = await open('Alex', { server: 'sofa-test.invalid:8997', knownHost: 'also-nothing.invalid' })
  await sit('Alex', 'friday-anime', film('Paper Birds - 01.mkv', 16))
  await expect(page.getByRole('alertdialog', { name: 'No internet' })).toBeVisible({ timeout: 40_000 })
})

test('no player', async ({ open }) => {
  const { page, choose } = await open('Alex', { mpv: [] })
  await choose(film('Paper Birds - 01.mkv', 16))
  await press(page, 'Drop your video here')
  await expect(page.getByRole('alertdialog', { name: 'The film player is missing' })).toBeVisible()
})

test('a broken film, and one that disappears', async ({ open, tag }) => {
  const { page, choose, folder } = await open('Alex', { server: '127.0.0.1:9' })
  const broken = join(folder, 'Paper Birds - 03.mkv')
  writeFileSync(broken, 'this is not a film')
  await choose(broken)
  await press(page, 'Drop your video here')
  await expect(page.getByText('This video does not open. Try another one.')).toBeVisible()
  const gone = join(folder, `${tag} - 04.mkv`)
  const { copyFileSync } = await import('node:fs')
  copyFileSync(film('Paper Birds - 01.mkv', 16), gone)
  await choose(gone)
  await press(page, 'Drop your video here')
  await expect(page.getByText('Your friends need the same file')).toBeVisible()
  rmSync(gone)
  await page.getByLabel('Your name').fill('Alex')
  await press(page, 'Take a seat')
  await expect(page.getByRole('alertdialog', { name: 'This video does not open' })).toBeVisible()
})
