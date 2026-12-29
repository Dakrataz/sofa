/** The living sofa in real windows: accessories, rooms, reactions, sleep. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ElectronApplication, Page } from '@playwright/test'
import { expect, test, type Sofa } from './sofa.ts'

const FILM = 'C:/films/Harbour of Paper Birds - 04 (2160p).mkv'
const NAME = 'Harbour of Paper Birds - 04 (2160p).mkv'

const seat = (page: Page, name: string): ReturnType<Page['locator']> => page.getByRole('listitem').filter({ hasText: name })
const pose = (page: Page, name: string): ReturnType<Page['locator']> => seat(page, name).locator('svg[data-pose]')
const button = (page: Page, name: string): ReturnType<Page['getByRole']> => page.getByRole('button', { name, exact: true })
/** how many drawings move within a moment */
const moving = (page: Page): Promise<number> =>
  page.evaluate(async () => {
    const all = document.getAnimations()
    const before = all.map((a) => a.currentTime)
    await new Promise((done) => setTimeout(done, 300))
    return all.filter((a, i) => a.currentTime !== before[i]).length
  })
const theme = (page: Page): Promise<string | undefined> => page.evaluate(() => document.documentElement.className)
const saved = (sofa: Sofa): Record<string, unknown> => JSON.parse(readFileSync(join(sofa.folder, 'profile.json'), 'utf8')) as Record<string, unknown>
const idle = (app: ElectronApplication, seconds: number): Promise<void> =>
  app.evaluate(({ powerMonitor }, s) => {
    powerMonitor.getSystemIdleTime = () => s
  }, seconds)

test('puts things on and off, and remembers them and the room', async ({ open }) => {
  const first = await open()
  const { page } = first
  await button(page, 'Bow').click()
  await expect(button(page, 'Bow')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Headphones').click()
  await expect(button(page, 'Bow')).toHaveAttribute('aria-pressed', 'false')
  await button(page, 'Headphones').click() // back on the sofa
  await expect(button(page, 'Headphones')).toHaveAttribute('aria-pressed', 'false')
  await button(page, 'Party hat').click()
  await button(page, 'Cozy cabin').click()
  expect(await theme(page)).toBe('theme-3')
  await first.sit('Alex', 'friday-anime', FILM)
  await expect(page.getByText('Room: friday-anime')).toBeVisible()
  await expect(button(page, 'Party hat')).toBeHidden()
  expect(await theme(page)).toBe('theme-3')
  expect(saved(first)).toMatchObject({ wears: 3, theme: 3 })
  await button(page, 'Cinema').click() // in the room it is saved at once
  await expect.poll(() => saved(first)['theme']).toBe(2)
  await button(page, 'Leave').click()
  await expect(button(page, 'Take a seat')).toBeVisible()
  expect(await theme(page)).toBe('theme-2')
  await first.app.close()

  const second = await open({ folder: first.folder })
  await expect(button(second.page, 'Party hat')).toHaveAttribute('aria-pressed', 'true')
  expect(await theme(second.page)).toBe('theme-2')
})

test('everybody sits in the same room and sees who reacts', async ({ open }) => {
  const [a, b] = await Promise.all([
    open({ profile: { name: 'Alex', room: 'friday-anime', look: 0, wears: 1, theme: 1 } }),
    open({ profile: { name: 'Mia', room: 'friday-anime', look: 3, theme: 3 } }),
  ])
  await a.sit('Alex', 'friday-anime', FILM)
  await expect(button(a.page, 'I am ready')).toBeEnabled()
  await expect(seat(a.page, 'Alex')).toContainText('Not ready yet')
  await b.sit('Mia', 'friday-anime', FILM)
  await expect(pose(a.page, 'Mia')).toHaveAttribute('data-pose', 'wave')
  expect(await moving(a.page)).toBeGreaterThan(3)
  await expect(seat(a.page, 'Mia')).toContainText('Just joined')
  await expect.poll(() => theme(b.page)).toBe('theme-1') // the room of who was here first
  await expect(pose(a.page, 'Mia')).toHaveAttribute('data-pose', 'sit')
  await expect(seat(a.page, 'Mia')).toContainText('Not ready yet')

  await button(b.page, 'Cozy cabin').click()
  await expect.poll(() => theme(a.page)).toBe('theme-3')
  await button(a.page, 'Rainy apartment').click()
  await expect.poll(() => theme(b.page)).toBe('theme-1')

  await button(b.page, 'Surprised').click()
  for (const { page } of [a, b]) await expect(pose(page, 'Mia')).toHaveAttribute('data-pose', 'wow')
  await button(a.page, 'Popcorn').click()
  for (const { page } of [a, b]) await expect(pose(page, 'Alex')).toHaveAttribute('data-pose', 'corn')
  for (const { page } of [a, b]) for (const name of ['Alex', 'Mia']) await expect(pose(page, name)).toHaveAttribute('data-pose', 'sit')
  await button(a.page, 'I am ready').click()
  await expect(pose(b.page, 'Alex')).toHaveAttribute('data-pose', 'eat')

  await b.page.getByRole('button', { name: 'I am ready' }).click()
  await button(a.page, 'Start for everyone').click()
  await expect(button(a.page, 'Show the film')).toBeVisible()
  await expect(button(a.page, 'Heart')).toBeHidden()
  await expect(pose(a.page, 'Mia')).toHaveAttribute('data-pose', 'sit')
  // Behind the film nothing may move, it needs the whole computer
  await expect.poll(() => moving(a.page)).toBe(0)
  await button(a.page, 'Leave').click()
  await expect(button(a.page, 'Take a seat')).toBeVisible()
  await expect.poll(() => moving(a.page)).toBeGreaterThan(1) // the rain goes on
})

test('falls asleep without mouse and keys, and not right after sitting down', async ({ open, room }) => {
  const mia = room.friend('Mia', NAME)
  const { app, page, sit } = await open({ settings: { sleepAfter: 3 } })
  await idle(app, 9_999)
  await sit('Alex', 'friday-anime', FILM)
  await expect(seat(page, 'Alex')).toContainText('Not ready yet')
  await expect(pose(page, 'Alex')).toHaveAttribute('data-pose', 'sleep', { timeout: 9_000 })
  await expect(seat(page, 'Alex')).toContainText('Asleep')
  await idle(app, 0)
  await expect(seat(page, 'Alex')).toContainText('Not ready yet')
  room.signal(mia, 'look', ['Mia', 3, 0, 'm', '0.2.0', 2, 1, 0, 0, 'm'])
  await expect(pose(page, 'Mia')).toHaveAttribute('data-pose', 'sleep')
})

test('a friend with 0.1.0 sits there as always', async ({ open, room }) => {
  const { page, sit } = await open({ profile: { name: 'Alex', room: 'friday-anime', look: 0, wears: 2, theme: 2 } })
  await sit('Alex', 'friday-anime', FILM)
  await expect(seat(page, 'Alex')).toContainText('Not ready yet')
  const theo = room.friend('Theo', NAME)
  room.signal(theo, 'look', ['Theo', 2, 0, 't'])
  await expect(seat(page, 'Theo')).toContainText('Older Sofa')
  await expect(pose(page, 'Theo')).toHaveAttribute('data-pose', 'sit')
  expect(await theme(page)).toBe('theme-2')
})

test('an old or broken profile still opens', async ({ open }) => {
  const [old, broken] = await Promise.all([
    open({ profile: { name: 'Alex', room: 'friday-anime', look: 4 } }),
    open({ profile: { name: 'Mia', room: 'friday-anime', look: '4', wears: 77, theme: 'cabin' } }),
  ])
  await expect(button(old.page, 'Red cap')).toHaveAttribute('aria-pressed', 'true')
  for (const { page } of [old, broken]) {
    expect(await theme(page)).toBe('theme-0')
    for (const thing of ['Headphones', 'Bow', 'Party hat']) await expect(button(page, thing)).toHaveAttribute('aria-pressed', 'false')
  }
})

test('nothing moves for people who asked for that, but everybody can still see who does what', async ({ open, room }) => {
  const names = ['Mia', 'Theo', 'Jonas']
  const friends = names.map((name) => room.friend(name, NAME, name === 'Jonas'))
  const { page, sit } = await open()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await sit('Alex', 'friday-anime', FILM)
  await expect(seat(page, 'Alex')).toContainText('Not ready yet')
  friends.forEach((f, i) => room.signal(f, 'look', [f.name, i + 1, 0, f.name, '0.2.0', 0, f.name === 'Theo' ? 1 : 0, 3, 5, 'x']))
  for (const [i, f] of friends.entries()) if (f.name === 'Mia') room.signal(f, 'react', i + 1)
  await expect(pose(page, 'Theo')).toHaveAttribute('data-pose', 'sleep')
  await expect(pose(page, 'Mia')).toHaveAttribute('data-pose', 'heart')
  await expect(pose(page, 'Jonas')).toHaveAttribute('data-pose', 'eat')
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0)
  await page.screenshot({ path: 'test-results/look/6x-no-movement.png' })
})

test('one click pokes a friend, and their Sofa blinks when they do something else', async ({ open, room }) => {
  const [a, b] = await Promise.all([open(), open()])
  await a.sit('Alex', 'friday-anime', FILM)
  await b.sit('Mia', 'friday-anime', FILM)
  const theo = room.friend('Theo', NAME)
  room.signal(theo, 'look', ['Theo', 2, 0, 't', '0.3.0', 0, 0, 0, 0, 't'])
  await expect(pose(a.page, 'Mia')).toHaveAttribute('data-pose', 'sit', { timeout: 9_000 })
  await expect(button(a.page, 'Poke Mia')).toBeVisible()
  for (const name of ['Alex', 'Theo']) await expect(button(a.page, `Poke ${name}`)).toHaveCount(0) // myself, and an older Sofa
  await b.app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w.isFocusable())
    if (!win) return
    win.isFocused = () => false
    win.flashFrame = (on) => ((globalThis as { blinks?: boolean[] }).blinks ??= []).push(on)
  })
  const label = seat(a.page, 'Mia').getByText('Poke', { exact: true })
  await expect(label).toHaveCSS('opacity', '0')
  await button(a.page, 'Poke Mia').focus()
  for (const key of ['Shift+Tab', 'Tab']) await a.page.keyboard.press(key) // only then it counts as the keyboard
  await expect(label).toHaveCSS('opacity', '1')
  await a.page.keyboard.press('Enter')
  for (const { page } of [a, b]) await expect(pose(page, 'Mia')).toHaveAttribute('data-pose', 'poke')
  await expect(b.page.getByText('Alex pokes you!')).toBeVisible()
  await expect(a.page.getByText('Alex pokes Mia.')).toBeVisible()
  await a.page.screenshot({ path: 'test-results/look/6x-poke.png' })
  expect(await b.app.evaluate(() => (globalThis as { blinks?: boolean[] }).blinks)).toEqual([true])
  await expect(button(a.page, 'Poke Mia')).toBeFocused() // the new drawing does not take the keyboard away
  for (const { page } of [a, b]) await expect(pose(page, 'Mia')).toHaveAttribute('data-pose', 'sit', { timeout: 9_000 })
})

test('hammering on a reaction sends it only once', async ({ open, room }) => {
  const { page, sit } = await open()
  await sit('Alex', 'friday-anime', FILM)
  await expect(seat(page, 'Alex')).toContainText('Not ready yet')
  const reactions = (): number => room.members.flatMap((m) => m.sent('signal')).filter((c) => c.cmd === 'signal' && c.kind === 'react').length
  await page.evaluate(() => {
    for (let i = 0; i < 20; i++) document.querySelector<HTMLElement>('[aria-label="Heart"]')?.click()
  })
  await expect(pose(page, 'Alex')).toHaveAttribute('data-pose', 'heart')
  expect(reactions()).toBe(1)
  await page.waitForTimeout(800)
  await button(page, 'Crying').click()
  await expect(pose(page, 'Alex')).toHaveAttribute('data-pose', 'cry')
  expect(reactions()).toBe(2)
})
