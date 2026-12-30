/** Pictures of every screen in the sizes of the design, for comparing by eye, and the contrast of every text. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { german } from '../../src/shared/texts.de.ts'
import { texts } from '../../src/shared/texts.ts'
import { episodes } from './episodes.ts'
import { expect, github, here, test, type Sofa } from './sofa.ts'

const FILM = 'C:/films/Harbour of Paper Birds - 04 (2160p).mkv'
const NAME = 'Harbour of Paper Birds - 04 (2160p).mkv'
const OUT = 'test-results/look'
const { version } = JSON.parse(readFileSync(join(here, '../../package.json'), 'utf8')) as { version: string }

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
      // The dark layer lies between the wall and the header
      if (night && el.closest('header') && !el.closest('.pill')) behind = [28, 10, 25].map((dark, i) => dark * 0.72 + (behind[i] ?? 0) * 0.28)
      const [a, b] = [light(parse(getComputedStyle(el).color)), light(behind)].sort((x, y) => y - x) as [number, number]
      const ratio = (a + 0.05) / (b + 0.05)
      if (ratio < 4.5) found.push(`${walk.currentNode.textContent.trim()}: ${ratio.toFixed(2)}`)
    }
    return found
  })

/** The characters never stop moving, but the light does. */
const lightsChanged = (page: Page): Promise<unknown> =>
  page.evaluate(() => Promise.all(document.getAnimations().map((a) => a instanceof CSSTransition && a.finished)).then(() => undefined))

/** Is a note partly behind the reactions? */
const covered = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const [note, reactions] = ['.note span', '.reactions'].map((what) => document.querySelector(what)?.getBoundingClientRect())
    return !!note && !!reactions && note.right > reactions.left && note.bottom > reactions.top && note.top < reactions.bottom
  })

async function shot(sofa: Sofa, name: string): Promise<void> {
  await sofa.page.evaluate(() => document.fonts.ready)
  await sofa.page.screenshot({ path: `${OUT}/${name}.png` })
  expect(await hardToRead(sofa.page), name).toEqual([])
  expect(await sofa.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} fits`).toBe(true)
  expect(await covered(sofa.page), `${name}: the note can be read`).toBe(false)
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

test('start screen with a new version', async ({ open }) => {
  const web = await github({ tag_name: 'v12.10.10' })
  const sofa = await open({ settings: { newestSofa: web.url } })
  await expect(sofa.page.getByText('A new Sofa is here: 12.10.10')).toBeVisible()
  await size(sofa, 1280, 800)
  await shot(sofa, '1x-new-version')
  await size(sofa, 800, 560)
  await expect(sofa.page.getByRole('button', { name: 'Take a seat' })).toBeInViewport({ ratio: 1 })
  await shot(sofa, '1x-new-version-small')
  web.close()
})

test('waiting room', async ({ open, room }) => {
  const friends = [room.friend('Mia', NAME, true), room.friend('Jonas', NAME, true)]
  const theo = room.friend('Theo', null)
  const sofa = await open({ profile: { name: 'Alex', room: 'friday-anime', look: 0 } })
  const { page, sit } = sofa
  await size(sofa, 1280, 800)
  await sit('Alex', 'friday-anime', FILM)
  await expect(page.getByText('Not ready yet')).toBeVisible()
  ;[...friends, theo].forEach((f, i) => room.signal(f, 'look', [f.name, [3, 4, 2][i], 0, f.name, version]))
  room.play(true, 522)
  await expect(page.getByText('Episode 4, carries on from 08:42')).toBeVisible()
  await shot(sofa, '2-waiting-room')
  room.signal(theo, 'look', ['Theo', 2, 0, 'Theo'])
  await expect(page.getByText('Older Sofa')).toBeVisible()
  await shot(sofa, '2x-older')
  room.signal(theo, 'look', ['Theo', 2, 0, 'Theo', version])
  await expect(page.getByText('Older Sofa')).toBeHidden()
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
  await lightsChanged(page)
  await shot(sofa, '2c-countdown')
  await size(sofa, 1280, 800)
  await expect(page.getByRole('button', { name: 'Show the film' })).toBeVisible()
  await shot(sofa, '2x-film-open')
  room.play(true, 1420) // mpv stops on the last picture
  room.members.at(-1)?.send({ event: 'ended' })
  await expect(page.getByRole('button', { name: 'I am ready' })).toBeEnabled()
  await expect(page.getByText('That was it!')).toBeVisible()
  await lightsChanged(page)
  await shot(sofa, '2x-after-the-film')
})

const ROOMS = ['Orange living room', 'Rainy apartment', 'Cinema', 'Cozy cabin']

for (const [i, name] of ROOMS.entries()) {
  test(`the room: ${name}`, async ({ open, room }) => {
    const friends = ['Jonas', 'Mia', 'Theo'].map((friend) => room.friend(friend, NAME, friend !== 'Theo'))
    const sofa = await open({ profile: { name: 'Alex', room: 'friday-anime', look: 0, wears: 1, theme: i } })
    const { page, sit } = sofa
    await size(sofa, 1280, 800)
    await expect(page.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true')
    await shot(sofa, `5-${i}-start`)
    await sit('Alex', 'friday-anime', FILM)
    await expect(page.getByText('Not ready yet').first()).toBeVisible()
    friends.forEach((f, k) => room.signal(f, 'look', [f.name, [4, 3, 2][k], 0, f.name, version, [0, 3, 2][k], f.name === 'Theo' ? 1 : 0, i, 0, 'x']))
    await expect(page.getByText('Asleep')).toBeVisible()
    await shot(sofa, `5-${i}-waiting`)
    await size(sofa, 1920, 1000)
    await shot(sofa, `5-${i}-big`)
    await size(sofa, 1360, 660) // a small laptop
    await shot(sofa, `5-${i}-laptop`)
    await size(sofa, 800, 560)
    await expect(page.getByRole('button', { name: 'I am ready' })).toBeInViewport({ ratio: 1 })
    await shot(sofa, `5-${i}-small`)
    await size(sofa, 1280, 800)
    Object.assign(friends[2] ?? {}, { ready: true })
    room.update()
    await page.getByRole('button', { name: 'I am ready' }).click()
    await page.getByRole('button', { name: 'Start for everyone' }).click()
    await expect(page.locator('.count')).toHaveText('3')
    await lightsChanged(page)
    await shot(sofa, `5-${i}-countdown`)
  })
}

test('all reactions, and a full sofa', async ({ open, room }) => {
  const names = ['Ben', 'Jonas', 'Lena', 'Mia', 'Nora', 'Theo']
  const friends = names.map((name, i) => room.friend(name, NAME, i > 4))
  const sofa = await open({ profile: { name: 'Alex', room: 'friday-anime', look: 0, wears: 0, theme: 0 } })
  await size(sofa, 1280, 800)
  await sofa.sit('Alex', 'friday-anime', FILM)
  await expect(sofa.page.getByText('Not ready yet').first()).toBeVisible()
  friends.forEach((f, i) => room.signal(f, 'look', [f.name, i % 5, 0, f.name, version, i % 4, 0, 0, 0, 'x']))
  friends.forEach((f, i) => room.signal(f, 'react', (i % 5) + 1))
  await expect(sofa.page.locator('svg[data-pose="cry"]')).toBeVisible()
  await sofa.page.waitForTimeout(400)
  await shot(sofa, '6-reactions')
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

test('settings, and the longest name of a room', async ({ open }) => {
  const long = 'the-very-cozy-otter-room'
  const web = await github({ tag_name: 'v12.10.10' })
  const sofa = await open({ settings: { newestSofa: web.url } })
  const { page } = sofa
  const gear = page.getByRole('button', { name: 'Settings' })
  await expect(page.getByText('A new Sofa is here: 12.10.10')).toBeVisible()
  await size(sofa, 1280, 800)
  await gear.click()
  await expect(page.getByRole('switch', { name: 'Help a slow computer' })).toBeInViewport({ ratio: 1 })
  await shot(sofa, '7-settings')
  await size(sofa, 800, 560)
  await expect(page.getByRole('switch', { name: 'Help a slow computer' })).toBeInViewport({ ratio: 1 })
  await shot(sofa, '7-settings-small')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('switch')).toBeHidden()
  await sofa.sit('Alex', long, FILM)
  await expect(page.getByText('Not ready yet').first()).toBeVisible()
  for (const button of [gear, page.getByRole('button', { name: 'Copy invite' }), page.getByRole('button', { name: 'I am ready' })]) await expect(button).toBeInViewport({ ratio: 1 })
  await shot(sofa, '7-long-room-small')
  await size(sofa, 1280, 800)
  await shot(sofa, '7-long-room')
  web.close()
})

test('one more? in every state', async ({ open, room }) => {
  const films = episodes(4, 5)
  const mia = room.friend('Mia', NAME, true)
  const theo = room.friend('Theo', NAME, true)
  const sofa = await open({ profile: { name: 'Alex', room: 'friday-anime', look: 0, wears: 0, theme: 2 } })
  const { page, sit } = sofa
  await size(sofa, 1280, 800)
  await sit('Alex', 'friday-anime', films.path(4))
  await page.getByRole('button', { name: 'I am ready' }).click()
  await page.getByRole('button', { name: 'Start for everyone' }).click()
  await expect(page.getByRole('button', { name: 'Show the film' })).toBeVisible()
  room.play(true, 1420)
  room.members.at(-1)?.send({ event: 'ended' })
  for (const [i, f] of [mia, theo].entries()) room.signal(f, 'look', [f.name, 3 + i, 0, f.name, version, i, 0, 2, 0, 'x', i ? -5 : 5])
  await expect(page.getByText("Theo doesn't have it yet")).toBeVisible()
  await lightsChanged(page)
  await shot(sofa, '8-one-more')
  await page.getByRole('button', { name: 'One more' }).click()
  await expect(page.getByText('Waiting for the others')).toBeVisible()
  await shot(sofa, '8-one-more-picked')
  await size(sofa, 800, 560)
  for (const name of ['One more', 'Short break', 'Enough for today', 'Choose another video']) await expect(page.getByRole('button', { name })).toBeInViewport({ ratio: 1 })
  await shot(sofa, '8-one-more-small')
  films.remove()
})

test('a break, a poke, and an invite to another room', async ({ open, room }) => {
  const films = episodes(4, 5)
  const [mia, theo] = [room.friend('Mia', NAME, true), room.friend('Theo', NAME)]
  const sofa = await open({ profile: { name: 'Alex', room: 'friday-anime', look: 0, wears: 0, theme: 3 } })
  const { app, page, sit } = sofa
  await size(sofa, 1280, 800)
  await sit('Alex', 'friday-anime', FILM)
  await expect(page.getByText('Not ready yet').first()).toBeVisible()
  for (const [i, f] of [mia, theo].entries()) room.signal(f, 'look', [f.name, 3 + i, 0, f.name, version, i, 0, 3, 0, 'x', 0])
  room.play(true, 522)
  room.signal(mia, 'break', ['is', 299])
  await expect(page.getByRole('group', { name: 'Short break' })).toBeVisible()
  await page.getByRole('button', { name: 'Poke Theo' }).click()
  await expect(page.locator('svg[data-pose="poke"]')).toBeVisible()
  await page.waitForTimeout(150)
  await shot(sofa, '9-break-and-poke')
  await size(sofa, 800, 560)
  for (const name of ['One minute less', 'One minute more', 'I am ready', 'Popcorn']) await expect(page.getByRole('button', { name })).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => {
    const [a, b] = ['.break', '.reactions'].map((what) => document.querySelector(what)?.getBoundingClientRect())
    return !!a && !!b && a.bottom <= b.top
  }), 'the break is not behind the reactions').toBe(true)
  await shot(sofa, '9-break-small')
  await app.evaluate(({ app }) => app.emit('second-instance', {}, ['Sofa.exe', '--', 'sofa://room/saturday-anime'], ''))
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await shot(sofa, '9-invited-small')
  await size(sofa, 1280, 800)
  await shot(sofa, '9-invited')
  films.remove()
})

for (const language of ['en', 'de'] as const) {
  test(`alone, and lonely (${language})`, async ({ open, room }) => {
    const films = episodes(4, 5)
    const t = language === 'de' ? german : texts
    const sofa = await open({ settings: { language }, profile: { name: 'Alex', room: 'friday-anime', look: 3, wears: 1, theme: 1 } })
    const { app, page, choose, sit } = sofa
    const button = (name: string): ReturnType<Page['getByRole']> => page.getByRole('button', { name, exact: true })
    const both = async (name: string, ...buttons: string[]): Promise<void> => {
      for (const [w, h, end] of [[800, 560, '-small'], [1280, 800, '']] as const) {
        await size(sofa, w, h)
        for (const b of buttons) await expect(button(b), `${b} at ${w}`).toBeInViewport({ ratio: 1 })
        await shot(sofa, `solo-${language}-${name}${end}`)
      }
    }
    await both('0-with-friends', t.start.go, t.start.alone)
    await sit('Alex', 'friday-anime', films.path(4))
    await expect(page.getByText(t.room.lonely)).toBeVisible()
    await both('1-lonely', t.button.ready)
    await button(t.room.leave).click()
    await button(t.start.alone).click()
    await both('2-start', t.start.watch, t.start.friends)
    await choose(films.path(4))
    await page.getByRole('button', { name: /2160p|Harbour/ }).click()
    await button(t.start.watch).click()
    await expect(button(t.button.show)).toBeVisible()
    await both('3-film', t.button.show)
    room.play(false, 522)
    room.members[0]?.press('back')
    await expect(page.getByText(t.note.closedAlone)).toBeVisible()
    await lightsChanged(page)
    await both('4-back', t.start.watch, t.room.startOver)
    await app.evaluate(({ app }) => app.emit('second-instance', {}, ['Sofa.exe', '--', 'sofa://room/cozy-otter-7k3f9-m2xq8'], ''))
    await both('5-invited', t.invited.go, t.invited.stay)
    await button(t.invited.stay).click()
    await button(t.start.watch).click()
    await expect(button(t.button.show)).toBeVisible()
    room.play(true, 1420)
    room.members[0]?.send({ event: 'ended' })
    await expect(button(t.more.answers.more)).toBeVisible()
    await lightsChanged(page)
    await both('6-one-more', t.more.answers.more, t.more.answers.enough)
    films.remove()
  })
}

test('every screen in German', async ({ open, room }) => {
  const films = episodes(4)
  const t = german
  const web = await github({ tag_name: 'v12.10.10' })
  const friends = [room.friend('Bartholomäus', NAME, true), room.friend('Mia', NAME, true)]
  const theo = room.friend('Theo', null)
  const sofa = await open({ settings: { language: 'de', newestSofa: web.url }, profile: { name: 'Alex', room: 'friday-anime', look: 0 } })
  const { page, sit } = sofa
  const button = (name: string): ReturnType<Page['getByRole']> => page.getByRole('button', { name, exact: true })
  /** at the size of the design, and as small as people can make it */
  const both = async (name: string, ...buttons: string[]): Promise<void> => {
    for (const [w, h, end] of [[800, 560, '-small'], [1280, 800, '']] as const) {
      await size(sofa, w, h)
      for (const b of buttons) await expect(button(b), `${b} at ${w}`).toBeInViewport({ ratio: 1 })
      await shot(sofa, `de-${name}${end}`)
    }
  }
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('de')
  await expect(page.getByText(t.start.newSofa('12.10.10'))).toBeVisible()
  await both('1-start', t.start.go)
  await button(t.start.go).click()
  await both('1-nudge', t.start.go)
  await button(t.settings.label).click()
  await both('7-settings', t.settings.report)
  await button(t.settings.report).click()
  await expect(page.getByText(t.settings.reportSaved)).toBeVisible()
  await both('7-settings-saved', t.settings.report)
  await page.keyboard.press('Escape')
  await sit('Alex', 'the-very-cozy-otter-room', films.path(4))
  await expect(page.getByText(t.status.notReady)).toBeVisible()
  ;[...friends, theo].forEach((f, i) => room.signal(f, 'look', [f.name, [3, 4, 2][i], 0, f.name, i === 1 ? '' : version]))
  room.play(true, 522)
  await expect(page.getByText(t.status.older)).toBeVisible()
  await both('2-waiting', t.button.ready, t.room.startOver)
  await button(t.button.ready).click()
  await both('2-without', t.button.undo, t.room.startWithout(['Theo']))
  Object.assign(theo, { file: NAME, duration: 1444 })
  room.update()
  await expect(page.getByText(t.status.longer('24 Sekunden'))).toBeVisible()
  await both('2-longer', t.button.undo)
  Object.assign(theo, { duration: 1420, ready: true })
  room.update()
  await expect(button(t.button.start)).toBeEnabled()
  await both('2-start', t.button.start)
  await button(t.button.start).click()
  await expect(button(t.button.show)).toBeVisible()
  await both('2-film', t.button.show)
  room.play(true, 1420)
  room.members.at(-1)?.send({ event: 'ended' })
  ;[...friends, theo].forEach((f, i) => room.signal(f, 'look', [f.name, [3, 4, 2][i], 0, f.name, version, 0, 0, 0, 0, 'x', i ? -5 : 5]))
  await expect(page.getByText(t.more.missing(['Mia', 'Theo']))).toBeVisible()
  await lightsChanged(page)
  await both('8-one-more', t.more.answers.more, t.more.answers.break, t.more.answers.enough, t.more.find)
  await button(t.more.answers.more).click()
  await both('8-picked', t.more.answers.more, t.more.answers.break, t.more.answers.enough, t.more.find)
  ;[...friends, theo].forEach((f) => room.signal(f, 'vote', [5, 0]))
  await expect(button(t.more.answers.more)).toBeHidden()
  await both('8-find', t.more.find)
  for (const m of room.members) m.send({ event: 'error', code: 'player_failed' })
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await both('x-problem', t.settings.report)
  web.close()
  films.remove()
})
