/** The page behind every invite, docs/index.html, as GitHub serves it. */
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { extname, join } from 'node:path'
import { _electron, expect, test } from '@playwright/test'
import { invite, readLink } from '../../src/shared/rooms.ts'

const docs = join(import.meta.dirname, '../../../docs')
const KINDS: Record<string, string> = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const ROOMS = ['cozy-otter-7k3f9', 'fluffy-hedgehog-7k3f9-m2xq8', 'freitag-für-müde', 'a&b=c?d#e/f%20', '100%', "<img-src=x-onerror='x'>"]

test('says who is invited where, in both languages and on every computer', async () => {
  const asked: string[] = []
  const server = createServer((req, res) => {
    asked.push(req.url ?? '')
    try {
      const path = req.url === '/' ? '/index.html' : (req.url ?? '')
      res.writeHead(200, { 'content-type': KINDS[extname(path)] ?? 'text/plain' }).end(readFileSync(join(docs, path)))
    } catch {
      res.writeHead(404).end()
    }
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const home = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
  const app = await _electron.launch({ args: [join(import.meta.dirname, 'browser.cjs')] })
  const page = await app.firstWindow()
  const problems: string[] = []
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  page.on('pageerror', (e) => problems.push(String(e)))
  page.on('request', (r) => !r.url().startsWith(home) && problems.push(r.url()))
  const as = async (language: string, system: string): Promise<void> => {
    await page.addInitScript(([language, system]) => {
      Object.defineProperty(navigator, 'language', { value: language, configurable: true })
      Object.defineProperty(navigator, 'userAgent', { value: system, configurable: true })
    }, [language, system] as const)
  }
  const visit = async (hash: string): Promise<void> => {
    await page.goto('about:blank')
    await page.goto(home + hash)
  }
  const fits = (): Promise<boolean> => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)

  await as('en-GB', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)')
  for (const room of ROOMS) {
    const link = /https:\S+/.exec(invite(room))?.[0] ?? ''
    await visit(new URL(link).hash)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('You are invited!')
    await expect(page.locator('#room')).toHaveText(room)
    const href = (await page.getByRole('link', { name: 'Open Sofa' }).getAttribute('href')) ?? ''
    expect(readLink(href)).toBe(room)
    expect(await page.locator('main img').count()).toBe(0)
  }
  for (const hash of ['#%0A%20Evil%20%00Room', `#${'x'.repeat(3000)}`]) {
    await visit(hash)
    expect(await page.locator('#room').textContent()).toBe(readLink(`sofa://room/${hash.slice(1)}`))
  }
  await visit('#cozy-otter-7k3f9')
  await page.setViewportSize({ width: 1100, height: 900 })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: 'test-results/look/page-invite.png' })
  await expect(page.getByText('Everybody needs Sofa 1.0 or newer.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Download for Windows' })).not.toHaveClass(/second/)
  await expect(page.getByRole('link', { name: 'Download for Linux' })).toHaveClass(/second/)

  for (const hash of ['', '#', '#%20', '#%E0%A4%A']) {
    await visit(hash)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Watch together')
    await expect(page.getByRole('link', { name: 'Open Sofa' })).toBeHidden()
  }

  await as('de-AT', 'Mozilla/5.0 (X11; Linux x86_64)')
  await visit('#cozy-otter-7k3f9')
  await page.setViewportSize({ width: 360, height: 1250 })
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Du bist eingeladen!')
  await expect(page.locator('.files a').first()).toHaveText('Für Linux laden (.deb)')
  await expect(page.getByText('Alle brauchen Sofa 1.0 oder neuer.')).toBeVisible()
  expect(await page.locator('body').innerText()).not.toMatch(/undefined|Open|Copy|Download/)
  expect(await fits()).toBe(true)
  await page.screenshot({ path: 'test-results/look/page-german-small.png' })

  await as('en-US', 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)')
  await visit('#cozy-otter-7k3f9')
  await expect(page.getByText('Open this page there.')).toBeVisible()

  expect(problems).toEqual([])
  expect(asked.filter((url) => url.includes('otter'))).toEqual([]) // the room stays on this computer
  await app.close()
  server.close()
})
