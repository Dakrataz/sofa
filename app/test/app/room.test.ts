import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { expect, test, type Sofa } from './sofa.ts'

const FILM = 'C:/films/Harbour of Paper Birds - 04 (2160p).mkv'
const NAME = 'Harbour of Paper Birds - 04 (2160p).mkv'
const NEXT = 'D:/other/Harbour of Paper Birds - 05 (2160p).mkv'

const press = (page: Page, name: string | RegExp): Promise<void> => page.getByRole('button', { name }).click()
const sees = (page: Page, text: string | RegExp): Promise<void> => expect(page.getByText(text).first()).toBeVisible()
const seat = (page: Page, name: string): ReturnType<Page['locator']> => page.getByRole('listitem').filter({ hasText: name })
const isDark = (page: Page): Promise<boolean> => page.evaluate(() => document.querySelector('.night')?.classList.contains('dark') === true)

async function two(open: (o?: object) => Promise<Sofa>): Promise<[Sofa, Sofa]> {
  const [a, b] = await Promise.all([open(), open()])
  await b.page.getByRole('button', { name: 'Blue hair in a bun' }).click()
  await a.sit('Alex', 'friday-anime', FILM)
  await sees(a.page, 'Not ready yet')
  await b.sit('Mia', 'Friday Anime', FILM)
  await expect(seat(a.page, 'Mia')).toContainText('Not ready yet')
  await expect(seat(b.page, 'Alex')).toContainText('Not ready yet')
  return [a, b]
}

test('two windows go from the start screen to the film and back', async ({ open, room }) => {
  const [a, b] = await two(open)
  const [alex, mia] = room.members
  await sees(a.page, 'Episode 4')
  await press(a.page, 'I am ready')
  await expect(a.page.getByRole('button', { name: 'Waiting' })).toBeVisible()
  await expect(a.page.getByRole('button', { name: 'Start without Mia' })).toBeVisible()
  await expect(seat(b.page, 'Alex')).toContainText('Ready')
  await press(a.page, 'Waiting') // takes it back
  await expect(seat(b.page, 'Alex')).toContainText('Not ready yet')
  await press(a.page, 'I am ready')
  await press(b.page, 'I am ready')
  await expect(a.page.getByRole('button', { name: 'Start for everyone' })).toBeEnabled()

  await press(b.page, 'Start for everyone')
  for (const page of [a.page, b.page]) {
    await expect(page.locator('.count')).toHaveText(/[321]/)
    expect(await isDark(page)).toBe(true)
  }
  for (const page of [a.page, b.page]) await expect(page.getByRole('button', { name: 'Show the film' })).toBeVisible()
  expect(mia?.sent('play')).toHaveLength(1) // only the one who pressed start
  expect(alex?.sent('play')).toHaveLength(0)
  for (const m of [alex, mia]) {
    expect(m?.sent('window')).toEqual([{ cmd: 'window', visible: true, fullscreen: true, at: [expect.any(Number), expect.any(Number)] }])
    expect(m?.args).toContain('--hidden')
  }

  room.play(true, 1420)
  alex?.send({ event: 'ended' })
  for (const page of [a.page, b.page]) {
    await sees(page, 'That was it! What is next?')
    await expect(page.getByRole('button', { name: 'I am ready' })).toBeEnabled()
    expect(await isDark(page)).toBe(false)
  }
  expect(room.position).toBe(0)
  for (const m of [alex, mia]) expect(m?.commands).toContainEqual({ cmd: 'window', visible: false })

  await a.choose(NEXT)
  await press(a.page, 'Choose another video')
  await sees(a.page, 'Episode 5')
  await expect.poll(() => alex?.sent('load')).toEqual([{ cmd: 'load', file: NEXT, from_start: true }])
  await expect(seat(b.page, 'Alex')).toContainText('Has episode 5')
})

test('shows what is different, and who is missing', async ({ open, room }) => {
  const { page, sit } = await open()
  room.friend('Jonas', NAME, true)
  room.friend('Mia', NAME).duration = 1444
  const theo = room.friend('Theo', null)
  await sit('Alex', 'friday-anime', FILM)
  await expect(seat(page, 'Alex')).toContainText('Not ready yet')
  await expect(seat(page, 'Jonas')).toContainText('Ready')
  await expect(seat(page, 'Mia')).toContainText('Different file, 24 seconds longer')
  await expect(seat(page, 'Theo')).toContainText('Looking for the file')
  await press(page, 'I am ready')
  await expect(page.getByRole('button', { name: 'Start without Mia and Theo' })).toBeVisible()
  room.gone(theo, 'lost')
  await sees(page, 'Theo lost connection.')
  await expect(seat(page, 'Theo')).toHaveCount(0)
  await press(page, 'Start without Mia')
  await expect(page.getByRole('button', { name: 'Show the film' })).toBeVisible()
})

test('keeps two friends with the same name apart', async ({ open }) => {
  const [a, b] = await Promise.all([open(), open()])
  await a.sit('Alex', 'friday-anime', FILM)
  await sees(a.page, 'Not ready yet')
  await b.sit('Alex', 'friday-anime', FILM)
  await expect(seat(a.page, 'Alex')).toHaveCount(2)
  await expect(seat(b.page, 'Alex')).toHaveCount(2)
  await expect(b.page.getByText('Alex_')).toHaveCount(0)
  await press(b.page, 'I am ready')
  await expect(seat(b.page, 'Alex').first()).toContainText('Ready') // I always sit on the left
  await expect(seat(a.page, 'Alex').nth(1)).toContainText('Ready')
})

test('lets people join who come late', async ({ open, room }) => {
  const mia = room.friend('Mia', NAME, true)
  room.paused = false
  room.position = 300
  const { page, sit } = await open()
  await sit('Alex', 'friday-anime', FILM)
  await sees(page, 'The film is already running.')
  await press(page, 'Join the film')
  await expect(page.getByRole('button', { name: 'Show the film' })).toBeVisible()
  const me = room.members.find((m) => m !== mia)
  expect(me?.sent('window')).toHaveLength(1)
  expect(me?.sent('play')).toHaveLength(0)
  await press(page, 'Show the film')
  await expect.poll(() => me?.sent('window').length).toBe(2)
})

test('comes back when the film window is closed', async ({ open, room }) => {
  const [a, b] = await two(open)
  const [alex] = room.members
  for (const { page } of [a, b]) await press(page, 'I am ready')
  await press(a.page, 'Start for everyone')
  await expect(a.page.getByRole('button', { name: 'Show the film' })).toBeVisible()
  if (alex) {
    room.gone(alex, 'left')
    alex.send({ exit: 0 })
  }
  await sees(a.page, 'You closed the film. It is stopped for everyone.')
  await sees(b.page, 'Alex left.')
  await expect(b.page.getByRole('button', { name: 'Show the film' })).toBeVisible() // still sees the paused film
  await expect(a.page.getByRole('button', { name: 'Join the film' })).toBeEnabled()
})

test('is ready again by itself after a short connection loss', async ({ open, room }) => {
  room.friend('Mia', NAME)
  const { page, sit } = await open()
  await sit('Alex', 'friday-anime', FILM)
  await press(page, 'I am ready')
  const me = room.members[1]
  await expect.poll(() => me?.ready).toBe(true)
  if (!me) return
  me.send({ event: 'connection', online: false })
  me.ready = false
  await sees(page, 'Lost the connection. Trying again.')
  me.send({ event: 'connection', online: true })
  await expect.poll(() => me.ready).toBe(true)
  await expect(page.getByText('Lost the connection. Trying again.')).toHaveCount(0)
  await expect(seat(page, 'Alex')).toContainText('Ready')
})

test('says goodbye when leaving and when closing the window', async ({ open, room }) => {
  const [a, b] = await two(open)
  await press(a.page, 'Leave')
  await sees(a.page, 'What are we watching?')
  await sees(b.page, 'Alex left.')
  await press(a.page, 'Take a seat') // name, room and video are still there
  await expect(seat(b.page, 'Alex')).toBeVisible()
  await b.app.close()
  await sees(a.page, 'Mia left.')
  expect(room.members.map((m) => m.name)).toEqual(['Alex'])
})

test('works with the keyboard alone', async ({ open, room }) => {
  const { page, choose } = await open({ profile: { name: 'Alex', room: 'friday-anime', look: 1 } })
  await choose(FILM)
  const focused = (): Promise<string> => page.evaluate(() => (document.activeElement as HTMLElement | null)?.innerText || document.activeElement?.id || document.activeElement?.getAttribute('aria-label') || '')
  const tabTo = async (wanted: RegExp): Promise<void> => {
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('Tab')
      if (wanted.test(await focused())) return
    }
    throw new Error(`Tab never reaches ${wanted}`)
  }
  await tabTo(/Drop your video/)
  expect(await page.evaluate(() => getComputedStyle(document.activeElement as Element).outlineStyle)).toBe('solid')
  await page.keyboard.press('Enter')
  await sees(page, 'Your friends need the same file')
  await tabTo(/Take a seat/)
  await page.keyboard.press('Enter')
  await sees(page, 'Not ready yet')
  await tabTo(/I am ready/)
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Start for everyone' })).toBeEnabled()
  expect(room.members[0]?.ready).toBe(true)
})

test('what happens on top of the film', async ({ open, room }) => {
  const [a, b] = await two(open)
  const [alex, mia] = room.members
  if (!alex || !mia) throw new Error('nobody is here')
  for (const { page } of [a, b]) await press(page, 'I am ready')
  await press(a.page, 'Start for everyone')
  await expect(b.page.getByRole('button', { name: 'Show the film' })).toBeVisible()
  await expect.poll(() => alex.film?.people).toEqual([{ look: 0, wears: 0, plate: 'Alex', away: false }, { look: 3, wears: 0, plate: 'Mia', away: false }])
  expect(alex.film).toMatchObject({ title: 'Harbour of Paper Birds', episode: 'Episode 4', online: true, card: null })
  expect(alex.film?.languages.names).toMatchObject({ de: 'German' })
  expect(alex.film?.languages.home.at(-1)).toBe('en')

  room.play(true, 522, mia)
  await expect.poll(() => alex.film?.card).toMatchObject({ title: 'Mia paused for everyone', text: 'The film is stopped for everyone at 08:42.', choices: [] })
  await expect.poll(() => mia.film?.card).toMatchObject({ title: 'You paused for everyone' })
  mia.press('card', 'snacks')
  for (const m of [alex, mia]) await expect.poll(() => m.film?.card?.title).toBe('Mia is getting snacks')
  mia.press('chat', 'popcorn?')
  await expect.poll(() => alex.film?.chat.map((l) => `${l.who}: ${l.text}`)).toEqual(['Mia: is getting snacks', 'Mia: popcorn?'])
  mia.press('react', 5)
  await expect.poll(() => alex.film?.pop).toMatchObject({ kind: 5, who: 'Mia' })
  alex.press('card', 'carry_on')
  for (const m of [alex, mia]) await expect.poll(() => m.film?.card).toBeNull()
  expect(room.paused).toBe(false)

  alex.press('back')
  await sees(a.page, 'You closed the film. It is stopped for everyone.')
  expect(alex.commands).toContainEqual({ cmd: 'window', visible: false })
  await expect.poll(() => mia.film?.card?.title).toBe('Alex went back to the sofa')
  expect(room.paused).toBe(true)

  await press(a.page, 'Join the film')
  await expect.poll(() => alex.film?.card?.title).toBe('The film is stopped')
  room.gone(mia, 'lost')
  await expect.poll(() => alex.film?.card).toMatchObject({ title: 'Mia lost connection', picture: 'cable' })
})

test('knows the next day where the film stopped, and the languages', async ({ open, room }) => {
  const folder = mkdtempSync(join(tmpdir(), 'sofa-memory-'))
  try {
    const first = await open({ folder })
    await first.sit('Alex', 'friday-anime', FILM)
    await press(first.page, 'I am ready')
    await press(first.page, 'Start for everyone')
    await expect(first.page.getByRole('button', { name: 'Show the film' })).toBeVisible()
    await expect(first.page.getByText('Start from the beginning')).toHaveCount(0)
    room.members[0]?.press('language', { kind: 'sub', lang: 'de', title: 'Full' })
    room.play(false, 522)
    await expect.poll(() => room.members[0]?.film?.languages.sub).toEqual({ lang: 'de', title: 'Full' })
    await first.app.close()
    room.position = 0

    const { app, page, sit } = await open({ folder })
    await sit('Alex', 'friday-anime', FILM)
    await sees(page, 'Episode 4, carries on from 08:42')
    const me = room.members[0]
    expect(me?.sent('seek')).toEqual([{ cmd: 'seek', position: 522 }])
    expect(me?.film?.languages.sub).toEqual({ lang: 'de', title: 'Full' })
    await press(page, 'Start from the beginning')
    await expect(page.getByText('Start from the beginning')).toHaveCount(0)
    expect(room.position).toBe(0)
    await app.close()
  } finally {
    rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
})
