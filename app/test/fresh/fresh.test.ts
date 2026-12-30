/**
 * Installs Sofa on a computer that has never seen it, opens it, and clicks on an invite as a browser would.
 * Runs only on GitHub's computers (.github/workflows/build.yml), because it changes the computer it runs on.
 */
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { _electron, expect, test, type Page } from '@playwright/test'

const files = join(import.meta.dirname, '../../../fresh')
const windows = process.platform === 'win32'
const data = windows ? join(process.env['APPDATA'] ?? '', 'Sofa') : join(homedir(), '.config/Sofa')
const { version } = JSON.parse(readFileSync(join(import.meta.dirname, '../../package.json'), 'utf8')) as { version: string }

test.skip(!process.env['CI'], 'only for a computer that is thrown away afterwards')
test.describe.configure({ mode: 'serial' })

const run = (program: string, ...args: string[]): string => execFileSync(program, args, { encoding: 'utf8', timeout: 120_000 }).trim()
const log = (): string => (existsSync(join(data, 'logs/sofa.log')) ? readFileSync(join(data, 'logs/sofa.log'), 'utf8') : '')
const clicks = (): number => log().split('an invite was clicked').length - 1
/** What a browser does with the button "Open Sofa". On Linux a big desktop asks "gio", and a small one has only "xdg-open". */
const click = (room: string, how: 'xdg-open' | 'gio open'): void =>
  void (windows ? run('cmd', '/c', 'start', '', `sofa://room/${room}`) : execFileSync('sh', ['-c', `${how} 'sofa://room/${room}' >/dev/null 2>&1 &`]))
const quit = (): void => void (windows ? run('taskkill', '/im', 'Sofa.exe', '/f', '/t') : run('sh', '-c', 'pkill -x sofa; pkill -f "[.]mount_Sofa"; sleep 1; true'))

const film = join(import.meta.dirname, 'Paper Birds - 04.mkv')

/** Opens the installed program, and looks at everything somebody new would see. */
async function look(program: string, check: (page: Page, choose: () => Promise<void>) => Promise<void>): Promise<void> {
  const app = await _electron.launch({ executablePath: program, args: [], timeout: 60_000 })
  try {
    const page = await app.firstWindow()
    await page.getByRole('heading', { level: 1 }).waitFor()
    expect(await app.evaluate(({ app }) => [app.isPackaged, app.getVersion(), app.getPath('userData')])).toEqual([true, version, data])
    await check(page, async () => {
      await app.evaluate(({ dialog }, path) => {
        dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] })
      }, film)
      await page.getByRole('button', { name: 'Drop your video here' }).click()
    })
  } finally {
    await app.close()
  }
}
const room = (page: Page): ReturnType<Page['locator']> => page.getByRole('textbox', { name: 'Room' })

/** Sofa runs already, or not. The link has to work both times. */
async function invites(program: string, how: 'xdg-open' | 'gio open' = 'xdg-open'): Promise<void> {
  await look(program, async (page, choose) => {
    await choose()
    await expect(page.getByText('Paper Birds, episode 4')).toBeVisible() // so the film player that came along works
    const before = clicks()
    click('paper-crane-12', how)
    await expect(room(page)).toHaveValue('paper-crane-12')
    expect(clicks()).toBe(before + 1)
    await page.screenshot({ path: 'test-results/invited.png' })
  })
  const [starts, before] = [log().split(' starts on ').length, clicks()]
  click('cozy-otter-7k3f9', how)
  await expect.poll(clicks).toBe(before + 1)
  await expect.poll(() => log().split(' starts on ').length).toBe(starts + 1)
  quit()
}

test('Windows: installs over the version before, keeps everything, and opens invites', async () => {
  test.skip(!windows)
  const program = join(process.env['LOCALAPPDATA'] ?? '', 'Programs/sofa/Sofa.exe')
  const links = (): string => {
    try {
      return run('reg', 'query', 'HKCU\\Software\\Classes\\sofa\\shell\\open\\command', '/ve')
    } catch {
      return ''
    }
  }
  run(join(files, 'old/Sofa-Setup.exe'), '/S')
  await expect.poll(() => existsSync(program)).toBe(true)
  // As 0.4.0 saves it
  mkdirSync(data, { recursive: true })
  writeFileSync(join(data, 'profile.json'), JSON.stringify({ name: 'Bartholomew', room: 'friday-anime', look: 4, wears: 2, theme: 3, light: false, language: 'en' }))
  run(join(files, 'new/Sofa-Setup.exe'), '/S')
  await expect.poll(links).toContain(`"${program.replaceAll('/', '\\')}" "--" "%1"`)
  await look(program, async (page) => {
    await expect(page.getByLabel('Your name')).toHaveValue('Bartholomew')
    await expect(room(page)).toHaveValue('friday-anime')
    await expect(page.getByRole('button', { name: 'With friends' })).toHaveAttribute('aria-pressed', 'true')
    for (const name of ['Red cap', 'Bow', 'Cozy cabin']) await expect(page.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true')
  })
  await invites(program)
  run(join(process.env['LOCALAPPDATA'] ?? '', 'Programs/sofa/Uninstall Sofa.exe'), '/S')
  await expect.poll(links, { timeout: 60_000 }).toBe('')
  await expect.poll(() => existsSync(program), { timeout: 60_000 }).toBe(false)
})

const handler = (): string => run('xdg-mime', 'query', 'default', 'x-scheme-handler/sofa')

test('Linux: the .deb brings the film player along and opens invites', async () => {
  test.skip(windows)
  run('sudo', 'apt-get', 'install', '-yqq', join(files, 'new/Sofa.deb'))
  expect(handler()).toMatch(/^sofa.*\.desktop$/)
  await invites('/opt/Sofa/sofa')
  run('sudo', 'apt-get', 'remove', '-yqq', 'sofa')
  await expect.poll(handler).toBe('')
})

test('Linux: the AppImage opens invites after its first start, also from another folder', async () => {
  test.skip(windows)
  run('sudo', 'sysctl', '-w', 'kernel.apparmor_restrict_unprivileged_userns=0')
  const folder = join(homedir(), 'My films 100%')
  mkdirSync(folder, { recursive: true })
  const program = join(folder, 'Sofa.AppImage')
  run('cp', join(files, 'new/Sofa.AppImage'), program)
  chmodSync(program, 0o755)
  expect(handler()).toBe('')
  await look(program, async () => {
    await expect.poll(handler).toBe('sofa-appimage.desktop')
  })
  run('desktop-file-validate', join(homedir(), '.local/share/applications/sofa-appimage.desktop'))
  await invites(program, 'gio open')
  expect(log()).not.toMatch(/Z problem /)
  // Somebody tidies up. The link must not point to nothing for ever
  const moved = join(homedir(), 'Sofa.AppImage')
  run('mv', program, moved)
  await look(moved, async () => {
    await expect.poll(() => readFileSync(join(homedir(), '.local/share/applications/sofa-appimage.desktop'), 'utf8')).toContain(`TryExec=${moved}\n`)
  })
  await invites(moved)
  rmSync(folder, { recursive: true, force: true })
})
