/** Watching alone, with real windows and a fake bridge. */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { episodes, nameOf } from './episodes.ts'
import { expect, test } from './sofa.ts'

const button = (page: Page, name: string): ReturnType<Page['getByRole']> => page.getByRole('button', { name, exact: true })

test('alone: pick a video, press once, and the film is there', async ({ open, room }) => {
  const films = episodes(4, 5)
  const { page, choose, app } = await open()
  await expect(button(page, 'With friends')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Just me').click()
  await expect(page.getByRole('heading', { name: 'What are you watching?' })).toBeVisible()
  await expect(page.getByRole('textbox')).toHaveCount(0) // no name, and no room
  await button(page, 'Watch now').click()
  await expect(page.getByText('Pick your video first.')).toBeVisible()
  await choose(films.path(4))
  await page.getByRole('button', { name: 'Drop your video here' }).click()
  await expect(page.getByText('you need no internet')).toBeVisible()
  await button(page, 'Watch now').click()

  await expect(button(page, 'Show the film')).toBeVisible()
  const [me] = room.members
  if (!me) throw new Error('nobody came')
  expect(me.args).toContain('--solo')
  expect(me.args.filter((a) => /^--(host|room)/.test(a))).toEqual([])
  expect([me.sent('play').length, me.sent('window')[0], room.paused]).toEqual([1, expect.objectContaining({ visible: true, fullscreen: true }), false])
  await expect.poll(() => me.film).toMatchObject({ solo: true, people: [], chat: [], card: null })
  for (const name of ['Copy invite', 'Leave', 'Heart']) await expect(button(page, name)).toHaveCount(0)
  await expect(page.getByText('Room:')).toHaveCount(0)
  await expect(page.getByText('You', { exact: true })).toBeVisible()

  // Back to the sofa, and on again
  room.play(false, 300)
  me.press('back')
  await expect(page.getByText('Your film waits for you here.')).toBeVisible()
  await expect(page.getByText('Episode 4, carries on from 05:00')).toBeVisible()
  await expect.poll(() => me.film?.card).toBeNull()
  await button(page, 'Watch now').click()
  await expect(button(page, 'Show the film')).toBeVisible()
  expect(room.paused).toBe(false)

  // The end, and the next one opens by itself
  room.play(true, 1420)
  me.send({ event: 'ended' })
  await expect(page.getByRole('heading', { name: 'One more?' })).toBeVisible()
  await expect(button(page, 'Short break')).toHaveCount(0)
  await button(page, 'One more').click()
  await expect(button(page, 'Show the film')).toBeVisible()
  expect([me.file, room.paused, room.position]).toEqual([nameOf(5), false, 0])

  // An invite asks first, and then it is about friends again
  me.press('back')
  await app.evaluate(({ app }) => app.emit('second-instance', {}, ['Sofa.exe', '--', 'sofa://room/friday-anime'], ''))
  await expect(page.getByRole('heading', { name: 'Go to your friends?' })).toBeVisible()
  await button(page, 'Go there').click()
  await expect(button(page, 'With friends')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('textbox', { name: 'Room' })).toHaveValue('friday-anime')
  await expect(page.getByText('Easy to guess')).toHaveCount(0) // nobody can change the room of an invite
  await button(page, 'Take a seat').click()
  await expect(page.getByText('Tell us your name first.')).toBeVisible()
  films.remove()
})

test('Sofa remembers who watches, and one click goes back to friends', async ({ open }) => {
  const films = episodes(4)
  const { page, choose, app, folder } = await open({ profile: { name: 'Alex', room: 'cozy-otter-7k3f9', look: 2 } })
  await button(page, 'Just me').click()
  await choose(films.path(4))
  await page.getByRole('button', { name: 'Drop your video here' }).click()
  await button(page, 'Watch now').click()
  await expect(button(page, 'Show the film')).toBeVisible()
  await button(page, 'Settings').click()
  await button(page, 'Save a report').click()
  await expect(page.getByText('Saved')).toBeVisible()
  const report = readFileSync(join(folder, readdirSync(folder).find((file) => file.startsWith('Sofa-report-')) ?? ''), 'utf8')
  expect(report).toContain('starting the bridge, watching alone')
  for (const secret of ['Alex', 'otter', 'Harbour', 'Birds']) expect(report, secret).not.toContain(secret)
  await page.keyboard.press('Escape')
  await button(page, 'Back').click()
  await expect(button(page, 'Just me')).toHaveAttribute('aria-pressed', 'true')
  await app.close()

  const again = await open({ folder })
  await expect(button(again.page, 'Just me')).toHaveAttribute('aria-pressed', 'true')
  await button(again.page, 'With friends').click()
  await expect(again.page.getByLabel('Your name')).toHaveValue('Alex')
  await expect(again.page.getByRole('textbox', { name: 'Room' })).toHaveValue('cozy-otter-7k3f9')
  films.remove()
})

test('a room says when its name is easy to guess', async ({ open }) => {
  const { page } = await open()
  const field = page.getByRole('textbox', { name: 'Room' })
  await expect(field).toHaveValue(/^[a-z]+-[a-z]+-[a-z0-9]{5}-[a-z0-9]{5}$/)
  await expect(page.getByText('Easy to guess')).toHaveCount(0)
  await field.fill('friday anime')
  await expect(page.getByText('Easy to guess')).toBeVisible()
  await button(page, 'New room').click()
  await expect(page.getByText('Easy to guess')).toHaveCount(0)
})

test('alone, a film that does not open has nothing to do with the internet', async ({ open, room }) => {
  room.online = false // the bridge says that nobody answers
  const films = episodes(4)
  const { page, choose } = await open({ profile: { name: 'Alex', room: 'friday-anime', solo: true } })
  await choose(films.path(4))
  await page.getByRole('button', { name: 'Drop your video here' }).click()
  await button(page, 'Watch now').click()
  await expect(page.getByRole('alertdialog')).toContainText('The film player stopped')
  films.remove()
})
