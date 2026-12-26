/** Choosing the language behind the gear: at once, everywhere, only for me, and for good. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { german } from '../../src/shared/texts.de.ts'
import { expect, test, type Sofa } from './sofa.ts'

const FILM = 'C:/films/Harbour of Paper Birds - 04 (2160p).mkv'
const button = (sofa: Sofa, name: string): ReturnType<Sofa['page']['getByRole']> => sofa.page.getByRole('button', { name, exact: true })
const lang = (sofa: Sofa): Promise<string> => sofa.page.evaluate(() => document.documentElement.lang)

test('changes at once, keeps what was typed, and is still there the next day', async ({ open }) => {
  const sofa = await open()
  const { page, folder } = sofa
  await page.getByLabel('Your name').fill('Theo')
  await button(sofa, 'Settings').click()
  await expect(button(sofa, 'English')).toHaveAttribute('aria-pressed', 'true')
  await button(sofa, 'Deutsch').click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(german.start.title)
  await expect(button(sofa, 'Deutsch')).toBeVisible() // the card stays open
  await expect(button(sofa, 'Deutsch')).toBeFocused()
  await expect(button(sofa, 'Deutsch')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByLabel(german.start.name)).toHaveValue('Theo')
  expect(await lang(sofa)).toBe('de')
  expect(JSON.parse(readFileSync(join(folder, 'profile.json'), 'utf8'))).toMatchObject({ language: 'de' })
  await sofa.app.close()
  // The test tells Sofa that this is an English computer. What somebody chose counts more
  const next = await open({ folder })
  await expect(next.page.getByRole('heading', { level: 1 })).toHaveText(german.start.title)
  expect(await lang(next)).toBe('de')
})

test('reaches the room and the film that is running, and nobody else', async ({ open, room }) => {
  const [alex, mia] = [await open(), await open()] as [Sofa, Sofa]
  for (const [sofa, name] of [[alex, 'Alex'], [mia, 'Mia']] as const) {
    await sofa.sit(name, 'room-1', FILM)
    await button(sofa, 'I am ready').click()
  }
  await expect(button(alex, 'Start for everyone')).toBeEnabled()
  await button(alex, 'Settings').click()
  await button(alex, 'Deutsch').click()
  await expect(button(alex, german.button.start)).toBeVisible()
  await expect(alex.page.getByText(german.status.ready)).toHaveCount(2)
  await expect(button(mia, 'Start for everyone')).toBeVisible()
  await alex.page.keyboard.press('Escape')
  await button(alex, german.button.start).click()
  await expect(button(alex, german.button.show)).toBeVisible()
  const film = (name: string) => () => room.members.find((m) => m.name === name)?.film
  await expect.poll(film('Alex')).toMatchObject({ words: { subtitles: 'Untertitel' }, languages: { names: { ja: 'Japanisch' } } })
  await expect.poll(film('Mia')).toMatchObject({ words: { subtitles: 'Subtitles' } })
  await button(alex, german.settings.label).click()
  await button(alex, 'English').click()
  await expect.poll(film('Alex')).toMatchObject({ words: { subtitles: 'Subtitles' }, languages: { names: { ja: 'Japanese' } } })
  await expect(button(alex, 'Show the film')).toBeVisible()
})

test('works with the keyboard, and ignores nonsense', async ({ open }) => {
  const sofa = await open()
  await button(sofa, 'Settings').focus()
  await sofa.page.keyboard.press('Enter')
  await sofa.page.keyboard.press('Tab')
  await sofa.page.keyboard.press('Tab')
  await expect(button(sofa, 'Deutsch')).toBeFocused()
  await sofa.page.keyboard.press('Space')
  await expect(sofa.page.getByRole('heading', { level: 1 })).toHaveText(german.start.title)
  await sofa.page.evaluate(() => window.sofa.setLanguage('xx' as 'en'))
  await sofa.page.waitForTimeout(200)
  expect(JSON.parse(readFileSync(join(sofa.folder, 'profile.json'), 'utf8'))).toMatchObject({ language: 'de' })
})
