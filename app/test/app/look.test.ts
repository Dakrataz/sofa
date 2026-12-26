/** Pictures of every screen in the sizes of the design, for comparing by eye, and the contrast of every text. */
import type { Page } from '@playwright/test'
import { expect, test, type Sofa } from './sofa.ts'

const FILM = 'C:/films/Harbour of Paper Birds - 04 (2160p).mkv'
const NAME = 'Harbour of Paper Birds - 04 (2160p).mkv'
const OUT = 'test-results/look'

async function size(sofa: Sofa, width: number, height: number): Promise<void> {
  await sofa.app.evaluate(({ BrowserWindow }, [w, h]) => {
    const win = BrowserWindow.getAllWindows().find((w) => w.isFocusable())
    win?.setMinimumSize(1, 1)
    win?.setContentSize(w ?? 0, h ?? 0)
  }, [width, height])
  await expect.poll(() => sofa.page.evaluate(() => innerWidth)).toBe(width)
}

/** Everything that is hard to read: text, colours, ratio. */
const hardToRead = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const parse = (c: string): number[] => (c.match(/[\d.]+/g) ?? []).map(Number)
    const light = ([r = 0, g = 0, b = 0]: number[]): number =>
      [r, g, b].map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * ([0.2126, 0.7152, 0.0722][i] ?? 0), 0)
    const night = document.querySelector('.night.dark') !== null
    const found: string[] = []
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (walk.nextNode()) {
      const el = walk.currentNode.parentElement
      if (!el || !walk.currentNode.textContent?.trim() || !el.checkVisibility()) continue
      let behind: number[] = [255, 138, 76]
      for (let up: Element | null = el; up; up = up.parentElement) {
        const c = parse(getComputedStyle(up).backgroundColor)
        if (c.length === 3 || c[3] === 1) {
          behind = c
          break
        }
      }
      if (night && el.closest('header') && !el.closest('.pill')) behind = [92, 46, 39] // the dark layer over orange
      const [a, b] = [light(parse(getComputedStyle(el).color)), light(behind)].sort((x, y) => y - x) as [number, number]
      const ratio = (a + 0.05) / (b + 0.05)
      if (ratio < 4.5) found.push(`${walk.currentNode.textContent.trim()}: ${ratio.toFixed(2)}`)
    }
    return found
  })

async function shot(sofa: Sofa, name: string): Promise<void> {
  await sofa.page.evaluate(() => document.fonts.ready)
  await sofa.page.screenshot({ path: `${OUT}/${name}.png` })
  expect(await hardToRead(sofa.page), name).toEqual([])
  expect(await sofa.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} fits`).toBe(true)
}

test('start screen', async ({ open }) => {
  const sofa = await open({ profile: { name: 'Alex', room: 'friday-anime', look: 0 } })
  const { page, choose } = sofa
  await size(sofa, 1280, 800)
  await shot(sofa, '1-start')
  await page.getByRole('button', { name: 'Take a seat' }).click()
  await shot(sofa, '1x-nudge')
  await size(sofa, 1184, 549)
  await choose(FILM)
  await page.getByRole('button', { name: /Drop your video here/ }).click()
  await expect(page.getByText('4K HDR, 23:40, untouched quality')).toBeVisible()
  await shot(sofa, '1b-start-file-chosen')
  await size(sofa, 800, 560) // the smallest window people can make
  await expect(page.getByRole('button', { name: 'Take a seat' })).toBeInViewport({ ratio: 1 })
  await shot(sofa, '1x-small')
})

test('waiting room', async ({ open, room }) => {
  const friends = [room.friend('Mia', NAME, true), room.friend('Jonas', NAME, true)]
  const theo = room.friend('Theo', null)
  const sofa = await open({ profile: { name: 'Alex', room: 'friday-anime', look: 0 } })
  const { page, sit } = sofa
  await size(sofa, 1280, 800)
  await sit('Alex', 'friday-anime', FILM)
  await expect(page.getByText('Not ready yet')).toBeVisible()
  ;[...friends, theo].forEach((f, i) => room.signal(f, 'look', [f.name, [3, 4, 2][i], 0]))
  room.play(true, 522)
  await expect(page.getByText('Episode 4, carries on from 08:42')).toBeVisible()
  await shot(sofa, '2-waiting-room')
  await page.getByRole('button', { name: 'I am ready' }).click()
  await expect(page.getByText('Start without Theo')).toBeVisible()
  await shot(sofa, '2x-start-without')
  Object.assign(theo, { file: NAME, duration: 1444 })
  room.update()
  await size(sofa, 800, 560)
  await expect(page.getByRole('button', { name: 'Waiting' })).toBeInViewport({ ratio: 1 })
  await shot(sofa, '2x-small')
  await size(sofa, 1184, 549)
  Object.assign(theo, { duration: 1420, ready: true })
  room.update()
  await expect(page.getByRole('button', { name: 'Start for everyone' })).toBeEnabled()
  await shot(sofa, '2b-everyone-ready')
  await page.getByRole('button', { name: 'Start for everyone' }).click()
  await expect(page.locator('.count')).toHaveText('3')
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)).then(() => undefined))
  await shot(sofa, '2c-countdown')
  await size(sofa, 1280, 800)
  await expect(page.getByRole('button', { name: 'Show the film' })).toBeVisible()
  await shot(sofa, '2x-film-open')
  room.play(true, 1420) // mpv stops on the last picture
  room.members.at(-1)?.send({ event: 'ended' })
  await expect(page.getByRole('button', { name: 'I am ready' })).toBeEnabled()
  await expect(page.getByText('That was it!')).toBeVisible()
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)).then(() => undefined))
  await shot(sofa, '2x-after-the-film')
})

test('problem card', async ({ open, room }) => {
  room.online = false
  const sofa = await open()
  await size(sofa, 1280, 800)
  await sofa.sit('Alex', 'friday-anime', FILM)
  await expect(sofa.page.getByRole('alertdialog')).toBeVisible()
  await shot(sofa, 'x-problem')
})

test('nothing moves for people who asked for that', async ({ open }) => {
  const { page } = await open()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.night') as Element).transitionDuration)).toMatch(/^0s/)
})
