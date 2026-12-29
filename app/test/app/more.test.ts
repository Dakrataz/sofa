/** "One more?" and the report, with real windows and real files. */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { FakeRoom, Member } from './fake-room.ts'
import { episodes, nameOf } from './episodes.ts'
import { expect, test, type Options, type Sofa } from './sofa.ts'

const button = (sofa: Sofa, name: string): ReturnType<Sofa['page']['getByRole']> => sofa.page.getByRole('button', { name, exact: true })
const member = (room: FakeRoom, name: string): Member => {
  const found = room.members.find((m) => m.name === name)
  if (!found) throw new Error(`${name} is not in the room`)
  return found
}

/** Alex and Mia have watched episode 4 to the end. */
async function evening(open: (options?: Options) => Promise<Sofa>, room: FakeRoom, alex: string, mia: string): Promise<[Sofa, Sofa]> {
  const both = [await open(), await open()] as [Sofa, Sofa]
  await both[0].sit('Alex', 'room-1', alex)
  await both[1].sit('Mia', 'room-1', mia)
  for (const sofa of both) await button(sofa, 'I am ready').click()
  await button(both[0], 'Start for everyone').click()
  for (const sofa of both) await expect(button(sofa, 'Show the film')).toBeVisible()
  room.play(true, 1420)
  member(room, 'Alex').send({ event: 'ended' })
  for (const { page } of both) await expect(page.getByRole('heading', { name: 'One more?' })).toBeVisible()
  return both
}

test('both want one more: the next episode opens for both, and they are ready', async ({ open, room }) => {
  const [a, b] = [episodes(4, 5), episodes(4, 5)]
  const [alex, mia] = await evening(open, room, a.path(4), b.path(4))
  await expect(alex.page.getByText('Episode 5 is ready. Nobody sees what you pick.')).toBeVisible()
  await button(alex, 'One more').click()
  await expect(button(alex, 'One more')).toHaveAttribute('aria-pressed', 'true')
  await expect(alex.page.getByText('Waiting for the others')).toBeVisible()
  expect(member(room, 'Alex').file).toBe(nameOf(4))
  await button(mia, 'One more').click()
  for (const sofa of [alex, mia]) {
    await expect(button(sofa, 'Start for everyone')).toBeEnabled()
    await expect(sofa.page.getByText('One more! Now comes episode 5.')).toBeVisible()
    await expect(sofa.page.getByRole('heading', { level: 1 })).toHaveText('Harbour of Paper Birds')
  }
  expect([member(room, 'Alex').file, member(room, 'Mia').file, room.position]).toEqual([nameOf(5), nameOf(5), 0])
  for (const sofa of [alex, mia]) expect(readFileSync(join(sofa.folder, 'logs/sofa.log'), 'utf8')).not.toContain('vote') // not even in our own log
  a.remove()
  b.remove()
})

test('a short break counts down for both, and can be longer or shorter', async ({ open, room }) => {
  const films = episodes(4, 5)
  const fast = (options?: Options): Promise<Sofa> => open({ ...options, settings: { second: 25 } })
  const [alex, mia] = await evening(fast, room, films.path(4), films.path(4))
  await button(alex, 'Short break').click()
  await button(mia, 'One more').click()
  const time = (sofa: Sofa): Promise<number> => sofa.page.getByRole('timer').innerText().then((text) => text.split(':').reduce((sum, part) => sum * 60 + Number(part), 0))
  for (const sofa of [alex, mia]) await expect(sofa.page.getByRole('group', { name: 'Short break' })).toBeVisible()
  const before = await time(mia)
  expect(before).toBeLessThanOrEqual(300)
  for (let i = 0; i < 3; i++) await button(alex, 'One minute more').click()
  await expect.poll(() => time(mia)).toBeGreaterThan(before + 60)
  await button(alex, 'I am ready').click()
  for (let i = 0; i < 9; i++) await button(mia, 'One minute less').click({ timeout: 1_000 }).catch(() => {})
  for (const { page } of [alex, mia]) {
    await expect(page.getByRole('group', { name: 'The break is over' })).toBeVisible()
    await expect(page.getByRole('timer')).toHaveText('00:00')
    await expect(page.getByRole('button', { name: 'One minute less' })).toBeDisabled()
  }
  expect(room.paused).toBe(true)
  await button(mia, 'I am ready').click()
  await button(mia, 'Start for everyone').click()
  for (const sofa of [alex, mia]) await expect(button(sofa, 'Show the film')).toBeVisible()
  await expect(alex.page.getByRole('timer')).toHaveCount(0)
  films.remove()
})

test('one has enough, and the other never finds out who it was', async ({ open, room }) => {
  const films = episodes(4, 5)
  const [alex, mia] = await evening(open, room, films.path(4), films.path(4))
  const before = await mia.page.locator('.screen').innerText()
  await button(alex, 'Enough for today').click()
  await expect(alex.page.getByText('Waiting for the others')).toBeVisible()
  expect(await mia.page.locator('.screen').innerText()).toBe(before)
  await button(mia, 'One more').click()
  for (const { page } of [alex, mia]) await expect(page.getByText('Enough for today. Good night!')).toBeVisible()
  expect(member(room, 'Mia').file).toBe(nameOf(4))
  films.remove()
})

test('somebody without the file can look for it', async ({ open, room }) => {
  const [a, b, other] = [episodes(4, 5), episodes(4), episodes(5, 6)]
  const [alex, mia] = await evening(open, room, a.path(4), b.path(4))
  await expect(alex.page.getByText("Mia doesn't have it yet.")).toBeVisible()
  await expect(mia.page.getByText('Episode 5 is not in your folder.')).toBeVisible()
  await mia.choose(other.path(6))
  await button(mia, 'Find it').click()
  await expect(mia.page.getByText('That is episode 6. We need episode 5.')).toBeVisible()
  for (const sofa of [alex, mia]) await button(sofa, 'One more').click()
  await expect(button(mia, 'One more')).toBeHidden()
  await mia.choose(other.path(5))
  await button(mia, 'Find it').click()
  await expect(button(alex, 'Start for everyone')).toBeEnabled()
  expect(member(room, 'Mia').file).toBe(nameOf(5))
  for (const f of [a, b, other]) f.remove()
})

test('a next episode that cannot be opened is no dead end', async ({ open, room }) => {
  const films = episodes(4, 5)
  const [alex, mia] = await evening(open, room, films.path(4), films.path(4))
  films.remove()
  for (const sofa of [alex, mia]) await button(sofa, 'Short break').click()
  for (const sofa of [alex, mia]) await expect(button(sofa, 'I am ready')).toBeEnabled()
})

test('the report is saved, and says nothing about people', async ({ open, room }) => {
  const films = episodes(4, 5)
  const [alex, mia] = await evening(open, room, films.path(4), films.path(4))
  member(room, 'Mia').send({ event: 'chat', from: 'Mia', me: true, text: 'my secret plan' })
  await button(mia, 'Settings').click()
  await button(mia, 'Save a report').click()
  await expect(mia.page.getByText('Saved')).toBeVisible()
  const [name = ''] = readdirSync(mia.folder).filter((file) => /^Sofa-report-[\d-]+\.txt$/.test(file))
  const text = readFileSync(join(mia.folder, name), 'utf8')
  for (const line of ['online', 'the film is loaded', 'friend 1: count', 'friend 1: ended']) expect(text).toContain(line)
  for (const secret of ['Alex', 'Mia', 'room-1', 'Harbour', 'Birds', 'secret', '.mkv', 'localhost', mia.folder, 'sofa-films', 'vote']) expect(text, secret).not.toContain(secret)
  await button(alex, 'Leave').click()
  films.remove()
})
