import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { expect, test } from './sofa.ts'

const FILM = 'C:/films/Harbour of Paper Birds - 04 (2160p).mkv'
const TECHNICAL = /error|code|exit|mpv\.exe|0x|undefined|null|bridge|syncplay|ENO|exception/i

async function card(page: Page, title: string): Promise<void> {
  await expect(page.getByRole('alertdialog', { name: title })).toBeVisible()
  expect(await page.locator('body').innerText()).not.toMatch(TECHNICAL)
}

test('no internet', async ({ open, room }) => {
  room.online = false
  const { app, page, sit, folder } = await open({ settings: { server: 'sofa-test.invalid:1', knownHost: 'also-nothing.invalid' } })
  await sit('Alex', 'friday-anime', FILM)
  await card(page, 'No internet')
  await app.evaluate(({ shell }) => {
    shell.openPath = (path) => ((globalThis as { opened?: string }).opened = path, Promise.resolve(''))
  })
  await page.getByRole('button', { name: 'Open log folder' }).click()
  await expect.poll(() => app.evaluate(() => (globalThis as { opened?: string }).opened)).toBe(join(folder, 'logs'))
  await expect.poll(() => existsSync(join(folder, 'logs', 'sofa.log')) && readFileSync(join(folder, 'logs', 'sofa.log'), 'utf8')).toContain('no_internet')
})

test('server not reachable, then it works again', async ({ open, room }) => {
  room.online = false
  const { page, sit } = await open()
  await sit('Alex', 'friday-anime', FILM)
  await card(page, 'Nobody answers')
  room.online = true
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('Not ready yet')).toBeVisible()
})

test('no player on this computer', async ({ open }) => {
  const { page, choose } = await open({ settings: { mpv: [] } })
  await choose(FILM)
  await page.getByRole('button', { name: /Drop your video here/ }).click()
  await card(page, 'The film player is missing')
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByText('What are we watching?')).toBeVisible()
})

test('a film that can not be read, on the start screen and in the room', async ({ open, room }) => {
  const { page, choose, sit } = await open()
  await choose('C:/films/broken.mkv')
  await page.getByRole('button', { name: /Drop your video here/ }).click()
  await expect(page.getByText('This video does not open. Try another one.')).toBeVisible()
  await sit('Alex', 'friday-anime', FILM)
  await expect(page.getByText('Not ready yet')).toBeVisible()
  await choose('C:/films/broken.mkv')
  await page.getByRole('button', { name: 'Choose another video' }).click()
  await expect(page.getByText('This video does not open. Try another one.')).toBeVisible()
  room.members[0]?.send({ event: 'error', code: 'file_unreadable' })
  await card(page, 'This video does not open')
  await choose(FILM)
  await page.getByRole('button', { name: 'Choose another video' }).click()
  await expect(page.getByText('Not ready yet')).toBeVisible()
})

test('a bridge that can not even start', async ({ open }) => {
  const { page, sit } = await open({ settings: { bridge: ['C:/nowhere/python.exe'] } })
  await sit('Alex', 'friday-anime', FILM)
  await card(page, 'The film player stopped')
})
