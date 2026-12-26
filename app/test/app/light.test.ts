/** Help for a slow computer: nothing moves, and the film is easier to draw. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { expect, test, type Sofa } from './sofa.ts'

const FILM = 'C:/films/Harbour of Paper Birds - 04 (2160p).mkv'
const NAME = 'Harbour of Paper Birds - 04 (2160p).mkv'
const saved = (sofa: Sofa): unknown => (JSON.parse(readFileSync(join(sofa.folder, 'profile.json'), 'utf8')) as Record<string, unknown>)['light']
const moving = (page: Page): Promise<number> => page.evaluate(() => document.getAnimations().length)
const help = (page: Page): ReturnType<Page['getByRole']> => page.getByRole('switch', { name: 'Help a slow computer' })

test('is remembered at once, and works with the keyboard', async ({ open }) => {
  const first = await open({ profile: { name: 'Alex', room: 'friday-anime', look: 0, theme: 1 } })
  const { page } = first
  expect(await moving(page)).toBeGreaterThan(1) // rain
  await page.getByRole('button', { name: 'Settings' }).focus()
  await page.keyboard.press('Enter')
  await expect(help(page)).toHaveAccessibleDescription(/Only for you/)
  await expect(help(page)).not.toBeChecked()
  await page.keyboard.press('Tab')
  await expect(help(page)).toBeFocused()
  await page.keyboard.press('Space')
  await expect(help(page)).toBeChecked()
  expect(await moving(page)).toBe(0)
  await expect.poll(() => saved(first)).toBe(true)
  await page.keyboard.press('Escape')
  await expect(help(page)).toBeHidden()
  await first.app.close()

  const second = await open({ folder: first.folder })
  expect(await moving(second.page)).toBe(0)
  await second.page.getByRole('button', { name: 'Settings' }).click()
  await expect(help(second.page)).toBeChecked()
  await second.page.getByText('Help a slow computer').click() // the words work too
  await expect(help(second.page)).not.toBeChecked()
  await expect.poll(() => moving(second.page)).toBeGreaterThan(1)
  await expect.poll(() => saved(second)).toBe(false)
})

test('reaches the film, also while it is running, and nobody else', async ({ open, room }) => {
  const mia = room.friend('Mia', NAME, true)
  const sofa = await open({ profile: { name: 'Alex', room: 'friday-anime', look: 0, light: true } })
  const { page, sit } = sofa
  await sit('Alex', 'friday-anime', FILM)
  await expect(page.getByText('Not ready yet')).toBeVisible()
  const alex = room.members.at(-1)
  await expect.poll(() => alex?.film).toMatchObject({ light: true, quiet: true })
  room.signal(mia, 'react', 2)
  await expect(page.locator('svg[data-pose="laugh"]')).toBeVisible()
  expect(await moving(page)).toBe(0)
  await page.getByRole('button', { name: 'I am ready' }).click()
  await page.getByRole('button', { name: 'Start for everyone' }).click()
  await expect(page.getByRole('button', { name: 'Show the film' })).toBeVisible()
  await page.getByRole('button', { name: 'Settings' }).click()
  await help(page).click()
  await expect.poll(() => alex?.film).toMatchObject({ light: false, quiet: false })
  await help(page).click()
  await expect.poll(() => alex?.film).toMatchObject({ light: true, quiet: true })
  expect(JSON.stringify(alex?.sent('signal'))).not.toContain('light')
})
