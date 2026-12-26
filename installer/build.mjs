/** Builds the installer for this computer's system: npm run installer (in app/). The result is in installer/out/app. */
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const project = join(import.meta.dirname, '..')
const app = join(project, 'app')
const out = join(import.meta.dirname, 'out')
const windows = process.platform === 'win32'
const python = windows ? join(project, '.venv/Scripts/python.exe') : join(project, '.venv/bin/python')

// Whatever these tools keep for the next time stays in this folder too
const keep = join(import.meta.dirname, 'work')
Object.assign(process.env, { ELECTRON_BUILDER_CACHE: join(keep, 'electron-builder'), PYINSTALLER_CONFIG_DIR: join(keep, 'pyinstaller'), electron_config_cache: join(keep, 'electron') })

const run = (program, args, cwd = project) => {
  console.log(`\n> ${[program, ...args].join(' ')}`)
  execFileSync(program, args, { cwd, stdio: 'inherit' })
}
const tool = (path, ...args) => run(process.execPath, [join(app, 'node_modules', path), ...args], app)

if (!existsSync(python)) throw new Error('There is no .venv yet. See "For developers" in README.md')
if (!existsSync(join(project, 'vendor/syncplay/syncplay'))) throw new Error('Syncplay is missing: git submodule update --init')
rmSync(out, { recursive: true, force: true })

if (windows) await import('./get-mpv.mjs')

run(python, ['-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', '-r', 'installer/requirements.txt'])
run(python, ['-m', 'PyInstaller', 'installer/sofa-bridge.spec', '--noconfirm', '--log-level', 'WARN', '--distpath', out, '--workpath', keep])

const licences = join(out, 'licences')
mkdirSync(licences, { recursive: true })
cpSync(join(project, 'licences'), licences, { recursive: true })
cpSync(join(project, 'LICENSE'), join(licences, 'sofa.txt'))
cpSync(join(project, 'vendor/syncplay/LICENSE'), join(licences, 'syncplay.txt'))
if (windows) cpSync(join(project, 'mpv/LICENSE.GPL'), join(licences, 'mpv.txt'))
run(python, ['installer/python_licences.py', join(licences, 'python-packages.txt')])

// npm only fetches the program Electron when it starts for the first time. Does nothing if it is there
tool('electron/install.js')
tool('electron-vite/bin/electron-vite.js', 'build')
// The address of the project, which .deb files have to name. GitHub tells us on its own computers.
const { GITHUB_SERVER_URL, GITHUB_REPOSITORY } = process.env
const homepage = GITHUB_REPOSITORY ? `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}` : 'https://github.com'
tool('electron-builder/cli.js', '--publish', 'never', `-c.extraMetadata.homepage=${homepage}`)
