/**
 * The packed app, as friends get it: npm run installer, then npm run test:installed.
 * It uses the public server, because the installed app can't be told to use another one.
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron, expect, test, type Page } from '@playwright/test'
import { speak, texts } from '../../src/shared/texts.ts'

const project = join(import.meta.dirname, '../../..')
const packed = join(project, 'installer/out/app/win-unpacked')
const film = join(project, 'test/test.mkv')

const press = (page: Page, name: string): Promise<void> => page.getByRole('button', { name }).click()

/** Which mpv windows belong to the packed app, and where their program is */
const films = (): string[] => {
  const command = 'Get-CimInstance Win32_Process -Filter "Name=\'mpv.exe\'" | ForEach-Object { $_.ExecutablePath }'
  return execFileSync('powershell', ['-NoProfile', '-Command', command], { encoding: 'utf8' }).split(/\r?\n/).filter((path) => path.startsWith(packed))
}

test('two packed apps watch together, on a computer without Python, Node or mpv', async () => {
  test.skip(process.platform !== 'win32', 'Windows only so far')
  const folders: string[] = []
  const room = `sofa-test-${Math.random().toString(36).slice(2, 10)}`
  const start = async (name: string): Promise<{ page: Page; log: () => string; close: () => Promise<void> }> => {
    const folder = mkdtempSync(join(tmpdir(), 'sofa-installed-'))
    folders.push(folder)
    const windows = process.env['SystemRoot'] ?? 'C:\\Windows'
    const env = { SystemRoot: windows, PATH: join(windows, 'System32'), ProgramFiles: 'C:\\nothing', TEMP: tmpdir(), TMP: tmpdir(), APPDATA: folder, LOCALAPPDATA: folder, USERPROFILE: folder }
    const app = await _electron.launch({ executablePath: join(packed, 'Sofa.exe'), args: [`--user-data-dir=${folder}`], env })
    const page = await app.firstWindow()
    // The packed app speaks the language of this computer, and can't be told to use another one
    await page.getByRole('heading', { level: 1 }).waitFor()
    speak((await page.evaluate(() => document.documentElement.lang)) === 'de' ? 'de' : 'en')
    expect(await app.evaluate(({ app }) => [app.isPackaged, app.getPath('userData')])).toEqual([true, folder])
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] })
    }, film)
    await page.getByLabel(texts.start.name).fill(name)
    await page.getByRole('textbox', { name: texts.start.room }).fill(room)
    await press(page, texts.start.drop)
    await page.getByText(texts.start.hint.sameFile).waitFor()
    await press(page, texts.start.go)
    return { page, log: () => readFileSync(join(folder, 'logs/sofa.log'), 'utf8'), close: () => app.close() }
  }
  const [a, b] = await Promise.all([start('Alex'), start('Mia')])
  try {
    for (const { page } of [a, b]) await expect(page.getByRole('listitem').filter({ hasText: texts.status.notReady })).toHaveCount(2)
    expect(films()).toEqual([join(packed, 'resources/mpv/mpv.exe'), join(packed, 'resources/mpv/mpv.exe')])
    for (const { page } of [a, b]) await press(page, texts.button.ready)
    await press(a.page, texts.button.start)
    for (const { page } of [a, b]) await expect(page.getByRole('button', { name: texts.button.show })).toBeVisible()
    for (const { log } of [a, b]) await expect.poll(log).toMatch(/"pause", "paused": false/)
    await a.page.waitForTimeout(3000)
    const click = (x: string, y: string): unknown[] =>
      JSON.parse(execFileSync(join(project, '.venv/Scripts/python.exe'), [join(import.meta.dirname, 'windows.py'), 'Sofa', 'press', x, y, 'first'], { encoding: 'utf8' }))
    // The buttons sleep until something moves, and a click on the picture only wakes them
    expect(click('M0', 'T200')).toHaveLength(1)
    await a.page.waitForTimeout(300)
    expect(click('M0', 'B43')).toHaveLength(1)
    for (const { log } of [a, b]) await expect.poll(() => log().split('"paused": false').at(-1)).toMatch(/"pause", "paused": true/)
    for (const { log } of [a, b]) expect(log()).not.toMatch(/\[problem\]|does not answer|something odd/)
  } finally {
    await Promise.all([a.close(), b.close()])
    await expect.poll(films).toEqual([])
    for (const folder of folders) rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }
})
