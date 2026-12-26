/** Starts real Sofa windows for a test, each with its own user data folder. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron, test as base, type ElectronApplication, type Page } from '@playwright/test'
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
}

export const here = import.meta.dirname

export async function openSofa(options: Options, folder: string): Promise<Sofa> {
  if (options.profile !== undefined) writeFileSync(join(folder, 'profile.json'), JSON.stringify(options.profile))
  const app = await _electron.launch({
    args: [join(here, '../..')],
    env: { ...(process.env as Record<string, string>), ...options.env, SOFA_TEST: JSON.stringify({ userData: folder, ...options.settings }) },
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
      await page.getByLabel('Your name').fill(name)
      await page.getByRole('textbox', { name: 'Room' }).fill(room)
      await choose(file)
      await page.getByRole('button', { name: /Drop your video here/ }).click()
      await page.getByText('Your friends need the same file').waitFor()
      await page.getByRole('button', { name: 'Take a seat' }).click()
    },
  }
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
