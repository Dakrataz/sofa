import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, github, here, test } from './sofa.ts'

const FILM = 'C:/films/Harbour of Paper Birds - 04 (2160p).mkv'
const { version } = JSON.parse(readFileSync(join(here, '../../package.json'), 'utf8')) as { version: string }

test('tells about a new version and opens our own page, whatever the answer says', async ({ open }) => {
  const web = await github({ tag_name: 'v99.0.0', html_url: 'https://example.com/trap' })
  const { app, page, sit } = await open({ settings: { newestSofa: web.url } })
  await expect(page.getByText('A new Sofa is here: 99.0.0')).toBeVisible()
  await app.evaluate(({ shell }) => {
    shell.openExternal = (url) => {
      Object.assign(globalThis, { opened: url })
      return Promise.resolve()
    }
  })
  await page.getByRole('button', { name: 'Get it' }).click()
  await expect.poll(() => app.evaluate(() => (globalThis as { opened?: string }).opened)).toBe('https://github.com/Dakrataz/sofa/releases/latest')
  // In the room there is something better to do, and back on the start screen it is still there
  await sit('Alex', 'friday-anime', FILM)
  await expect(page.getByText('Room: friday-anime')).toBeVisible()
  await expect(page.getByText('A new Sofa is here')).toBeHidden()
  await page.getByRole('button', { name: 'Leave' }).click()
  await expect(page.getByRole('button', { name: 'Get it' })).toBeVisible()
  expect(web.asked()).toBe(1)
  web.close()
})

for (const [what, answer, status] of [
  ['the same version', { tag_name: `v${version}` }, 200],
  ['an older version', { tag_name: 'v0.0.1' }, 200],
  ['no release yet', { message: 'Not Found' }, 404],
  ['nonsense', 'hello <b>there</b>', 200],
  ['an odd version', { tag_name: '99.0.0 <img src=x>' }, 200],
  ['no answer at all', null, 200],
] as const) {
  test(`says nothing about ${what}, and works as always`, async ({ open }) => {
    const web = await github(answer, status)
    const { page, sit } = await open({ settings: { newestSofa: web.url } })
    await expect.poll(web.asked).toBe(1)
    await sit('Alex', 'friday-anime', FILM)
    await expect(page.getByText('Room: friday-anime')).toBeVisible()
    await page.getByRole('button', { name: 'Leave' }).click()
    await expect(page.getByRole('button', { name: 'Take a seat' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Get it' })).toBeHidden()
    web.close()
  })
}

test('says nothing without internet', async ({ open }) => {
  const { page } = await open({ settings: { newestSofa: 'http://127.0.0.1:9/' } })
  await expect(page.getByRole('button', { name: 'Take a seat' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Get it' })).toBeHidden()
})
