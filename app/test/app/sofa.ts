/** Starts real Sofa windows for a test, each with its own user data folder. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron, test as base, type ElectronApplication, type Page } from '@playwright/test'
import { german } from '../../src/shared/texts.de.ts'
import { texts } from '../../src/shared/texts.ts'
import { FakeRoom } from './fake-room.ts'

export interface Sofa {
  app: ElectronApplication
  page: Page
  folder: string
  /** what the file dialog answers next */
  choose(file: string | null): Promise<void>
  /** fills in the start screen and takes a seat */
  sit(name: string, room: string, file: string): Promise<void>
}

export interface Options {
  settings?: Record<string, unknown>
  profile?: unknown
  env?: Record<string, string>
  folder?: string
  /** what Sofa starts with, such as a link */
  args?: string[]
}

export const here = import.meta.dirname

export async function openSofa(options: Options, folder: string): Promise<Sofa> {
  const t = (options.settings?.['language'] === 'de' ? german : texts).start
  if (options.profile !== undefined) writeFileSync(join(folder, 'profile.json'), JSON.stringify(options.profile))
  const app = await _electron.launch({
    args: [join(here, '../..'), ...(options.args ?? [])],
    env: { ...(process.env as Record<string, string>), ...options.env, SOFA_TEST: JSON.stringify({ userData: folder, language: 'en', ...options.settings }) },
  })
  const page = await app.firstWindow()
  await page.getByRole('heading', { level: 1 }).waitFor()
  const choose = (file: string | null): Promise<void> =>
    app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: path === null, filePaths: path === null ? [] : [path] })
    }, file)
  return {
    app,
    page,
    folder,
    choose,
    async sit(name, room, file) {
      await page.getByLabel(t.name).fill(name)
      await page.getByRole('textbox', { name: t.room }).fill(room)
      await choose(file)
      await page.getByRole('button', { name: t.drop }).click()
      await page.getByText(t.hint.sameFile).waitFor()
      await page.getByRole('button', { name: t.go }).click()
    },
  }
}

/** Stands in for GitHub and answers this. Null: it never answers. */
export async function github(answer: unknown, status = 200): Promise<{ url: string; asked: () => number; close: () => void }> {
  let asked = 0
  const server = createServer((_, res) => {
    asked++
    if (answer !== null) res.writeHead(status, { 'content-type': 'application/json' }).end(typeof answer === 'string' ? answer : JSON.stringify(answer))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const close = (): void => {
    server.close()
    server.closeAllConnections()
  }
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, asked: () => asked, close }
}

export const test = base.extend<{ room: FakeRoom; open: (options?: Options) => Promise<Sofa> }>({
  room: async ({}, use) => {
    const room = new FakeRoom()
    await use(room)
    room.close()
  },
  open: async ({ room }, use) => {
    const port = await room.open()
    const opened: Sofa[] = []
    const folders: string[] = []
    await use(async (options = {}) => {
      const folder = options.folder ?? mkdtempSync(join(tmpdir(), 'sofa-test-'))
      if (!options.folder) folders.push(folder)
      const node = process.execPath
      const sofa = await openSofa(
        {
          ...options,
          env: { SOFA_FAKE: String(port), ...options.env },
          settings: { bridge: [node, join(here, 'fake-bridge.mjs')], mpv: [node, join(here, 'fake-mpv.mjs')], knownHost: 'localhost', server: 'localhost:8997', ...options.settings },
        },
        folder,
      )
      opened.push(sofa)
      return sofa
    })
    await Promise.all(opened.map((s) => s.app.close().catch(() => {})))
    for (const folder of folders) rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  },
})
export { expect } from '@playwright/test'
