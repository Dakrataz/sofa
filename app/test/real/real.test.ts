import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test as base, type Page } from '@playwright/test'
import { openSofa, type Sofa } from '../app/sofa.ts'

const project = join(import.meta.dirname, '../../..')
const python = process.platform === 'win32' ? join(project, '.venv/Scripts/python.exe') : join(project, '.venv/bin/python')
const windowsOnly = process.platform === 'win32'

/** A small film with its own picture, made once. */
function film(name: string, seconds: number): string {
  const path = join(project, 'test', name)
  if (!existsSync(path)) {
    const source = ['-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=24', '-f', 'lavfi', '-i', 'sine', '-t', String(seconds)]
    execFileSync('ffmpeg', ['-v', 'error', ...source, '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', path])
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

const test = base.extend<{ open: (name: string, settings?: Record<string, unknown>) => Promise<Sofa>; tag: string }>({
  tag: async ({}, use) => use(`T${process.pid}${Date.now() % 100_000}`),
  open: async ({ tag }, use) => {
    const opened: Sofa[] = []
    const folders: string[] = []
    await use(async (name, settings = {}) => {
      const folder = mkdtempSync(join(tmpdir(), 'sofa-real-'))
      folders.push(folder)
      const title = `--title=${tag}-${name}|\${=time-pos}|\${pause}|\${fullscreen}|\${mute}|\${show-in-taskbar}`
      const sofa = await openSofa({ settings: { mpvArgs: [title, '--volume=0'], ...settings } }, folder)
      opened.push(sofa)
      return sofa
    })
    await Promise.all(opened.map((s) => s.app.close().catch(() => {})))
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

const press = (page: Page, name: string): Promise<void> => page.getByRole('button', { name }).click()
const seat = (page: Page, name: string): ReturnType<Page['locator']> => page.getByRole('listitem').filter({ hasText: name })

test('two apps, from the start screen to a synced film and on to the next episode', async ({ open, tag }) => {
  test.skip(!windowsOnly, 'looks at the film windows with Windows functions')
  const one = film('Paper Birds - 01.mkv', 16)
  const two = film('Paper Birds - 02.mkv', 40)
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

    // The end: everybody is back on the sofa, and nobody hears that the film is still running
    for (const { page } of [a, b]) await expect(page.getByText('That was it! What is next?')).toBeVisible()
    await a.page.waitForTimeout(1500)
    for (const { page } of [a, b]) {
      await expect(page.getByRole('button', { name: 'I am ready' })).toBeEnabled()
      await expect(page.getByText('Episode 1', { exact: true })).toBeVisible()
    }
    for (const f of Object.values(films(tag))) expect(f).toMatchObject({ paused: true, muted: true, minimized: true, taskbar: false })

    // The next episode, from the beginning
    await a.choose(two)
    await press(a.page, 'Choose another video')
    await expect(seat(b.page, 'Alex')).toContainText('Has episode 2')
    await b.choose(two)
    await press(b.page, 'Choose another video')
    for (const { page } of [a, b]) for (const name of ['Alex', 'Mia']) await expect(seat(page, name)).toContainText('Not ready yet')
    for (const { page } of [a, b]) await press(page, 'I am ready')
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
