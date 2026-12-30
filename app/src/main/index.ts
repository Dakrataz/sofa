import { randomInt } from 'node:crypto'
import { basename, dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, powerMonitor, screen, shell, systemPreferences, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { channels as c } from '../shared/channels.ts'
import { readFilmName } from '../shared/film.ts'
import { homeLanguages, languageNames } from '../shared/languages.ts'
import { invite } from '../shared/rooms.ts'
import { LANGUAGES, speak, texts } from '../shared/texts.ts'
import { WISHES, type Language, type MainButton, type VideoResult } from '../shared/types.ts'
import { startBridge } from './bridge.ts'
import { whatIsWrong } from './internet.ts'
import { introduceAppImage, roomIn } from './links.ts'
import { log } from './log.ts'
import { lastLanguages, placeOf, saveLanguages, savePlace } from './memory.ts'
import { findNext } from './next.ts'
import { readVideo } from './probe.ts'
import { freshRoom, loadProfile, saveProfile, tidyProfile } from './profile.ts'
import { saveReport } from './report.ts'
import { Runner } from './runner.ts'
import { folders, language, second, sleepAfter } from './settings.ts'
import { newerSofa, openDownload } from './update.ts'
import { stopWarmUp, warmUp } from './warmup.ts'

const BUTTONS: readonly MainButton[] = ['ready', 'undo', 'start', 'join', 'show']
const devPage = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL']
const page = join(import.meta.dirname, '../renderer/index.html')

let win: BrowserWindow | null = null

const me = {
  profile: loadProfile(),
  languages: lastLanguages(),
  session: randomInt(36 ** 5).toString(36),
  version: app.getVersion(),
  setup: () => ({
    home: homeLanguages(app.getPreferredSystemLanguages()),
    names: languageNames(spoken()),
    quiet: systemPreferences.getAnimationSettings().prefersReducedMotion,
  }),
}

const runner = new Runner(me, {
  startBridge,
  filmScreen() {
    if (!win) return undefined
    const { x, y, width, height } = screen.getDisplayMatching(win.getBounds()).bounds
    const middle = { x: x + Math.round(width / 2), y: y + Math.round(height / 2) }
    // mpv counts real pixels, Electron counts scaled ones
    const point = process.platform === 'win32' ? screen.dipToScreenPoint(middle) : middle
    return [point.x, point.y]
  },
  focusApp() {
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.moveTop()
    win.focus()
  },
  callApp() {
    if (win && !win.isFocused()) win.flashFrame(true)
  },
  diagnose: whatIsWrong,
  changed: (state) => win?.webContents.send(c.state, state),
  problem: (code) => log('problem', code),
  rememberPlace: ({ fileName, duration, place }) => savePlace(fileName, duration, place),
  rememberLanguages: saveLanguages,
  rememberProfile: saveProfile,
  findNext: (film) => findNext(film.path),
  openFilm: (path) => void useVideo(path),
  idle: () => powerMonitor.getSystemIdleTime(),
  sleepAfter,
  second,
})

const spoken = (): Language => runner.language ?? language()

/** the chosen video */
let picked: string | null = null

function prepareFilm(): void {
  if (win && picked) warmUp(picked, screen.getDisplayMatching(win.getBounds()), runner.light)
}

async function useVideo(path: string): Promise<VideoResult> {
  const [mine, next] = await Promise.all([readVideo(path), findNext(path)])
  if (mine === 'player_missing') runner.handle({ type: 'problem', code: mine })
  if (mine === 'unreadable') runner.handle({ type: 'badVideo' })
  if (typeof mine === 'string') return { ok: false, reason: mine }
  runner.handle({ type: 'video', mine: { ...mine, place: placeOf(mine.fileName, mine.duration), next } })
  picked = path
  prepareFilm()
  return { ok: true, video: mine.video() }
}

async function pickFile(folder?: string): Promise<string | null> {
  if (!win) return null
  const { filePaths } = await dialog.showOpenDialog(win, {
    title: texts.start.drop,
    ...(folder && { defaultPath: folder }),
    properties: ['openFile'],
    filters: [{ name: 'MKV, MP4', extensions: ['mkv', 'mp4', 'm4v'] }, { name: '*', extensions: ['*'] }],
  })
  return filePaths[0] ?? null
}

async function chooseVideo(): Promise<VideoResult> {
  const path = await pickFile()
  return path ? useVideo(path) : { ok: false, reason: 'cancelled' }
}

async function pickNext(): Promise<void> {
  const next = await pickFile(picked ? dirname(picked) : undefined)
  if (next) runner.handle({ type: 'found', next, episode: readFilmName(basename(next)).episode })
}

/** Only our own page may ask for something. */
const isOurs = (e: IpcMainEvent | IpcMainInvokeEvent): boolean => e.senderFrame !== null && e.senderFrame === win?.webContents.mainFrame

function listen(): void {
  const answer = (channel: string, work: (...args: unknown[]) => unknown): void =>
    ipcMain.handle(channel, (e, ...args: unknown[]) => {
      if (!isOurs(e)) throw new Error('not allowed')
      return work(...args)
    })
  const hear = (channel: string, work: (...args: unknown[]) => void): void => {
    ipcMain.on(channel, (e, ...args: unknown[]) => {
      if (isOurs(e)) work(...args)
    })
  }

  answer(c.getState, () => runner.view)
  answer(c.getProfile, loadProfile)
  answer(c.newRoomName, freshRoom)
  answer(c.chooseVideo, chooseVideo)
  answer(c.useVideo, (path) =>
    typeof path === 'string' && path ? useVideo(path) : ({ ok: false, reason: 'unreadable' } satisfies VideoResult),
  )
  answer(c.takeSeat, (value) => {
    const profile = tidyProfile(value)
    if (!(profile.name || profile.solo) || !runner.hasVideo) return
    saveProfile(profile)
    runner.sit(profile)
  })
  answer(c.copyInvite, () => clipboard.writeText(invite(runner.view.room)))
  hear(c.press, (button) => {
    const known = BUTTONS.find((b) => b === button)
    if (known) runner.handle({ type: 'press', button: known })
  })
  hear(c.startWithout, () => runner.handle({ type: 'startWithout' }))
  hear(c.startOver, () => runner.handle({ type: 'startOver' }))
  hear(c.react, (kind) => typeof kind === 'number' && runner.handle({ type: 'react', kind }))
  hear(c.pickTheme, (theme) => typeof theme === 'number' && runner.handle({ type: 'theme', theme }))
  hear(c.setLight, (on) => {
    if (typeof on !== 'boolean') return
    runner.handle({ type: 'light', on })
    if (runner.view.phase !== 'film') prepareFilm()
  })
  hear(c.setLanguage, (value) => {
    const [chosen] = LANGUAGES.find(([known]) => known === value) ?? []
    if (!chosen) return
    speak(chosen)
    runner.handle({ type: 'language', language: chosen })
  })
  hear(c.wish, (answer) => {
    const wish = WISHES.find((w) => w === answer)
    if (wish) runner.handle({ type: 'wish', wish })
  })
  hear(c.poke, (id) => typeof id === 'string' && runner.handle({ type: 'poke', id }))
  hear(c.stretchBreak, (longer) => typeof longer === 'boolean' && runner.handle({ type: 'stretch', longer }))
  hear(c.answerInvite, (go) => typeof go === 'boolean' && runner.handle({ type: 'answerInvite', go }))
  answer(c.findNext, pickNext)
  hear(c.leave, () => runner.handle({ type: 'leave' }))
  hear(c.retry, () => runner.handle({ type: 'retry' }))
  hear(c.dismiss, () => runner.handle({ type: 'dismiss' }))
  hear(c.openLogFolder, () => void shell.openPath(folders.logs))
  answer(c.saveReport, () => saveReport(runner.light, spoken()))
  answer(c.getUpdate, newerSofa)
  hear(c.openDownload, openDownload)
}

/** the height of a title bar, roughly */
const TITLE_BAR = 40

function openWindow(): void {
  const { workAreaSize: free } = screen.getPrimaryDisplay()
  win = new BrowserWindow({
    width: Math.min(1280, free.width),
    height: Math.min(800, free.height - TITLE_BAR),
    // Smaller, and "Take a seat" would be out of sight
    minWidth: 820,
    minHeight: 600,
    useContentSize: true,
    show: false,
    title: texts.app,
    backgroundColor: '#FF8A4C',
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      additionalArguments: [`--sofa-language=${spoken()}`],
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  win.once('ready-to-show', () => win?.show())
  win.on('focus', () => win?.flashFrame(false))
  win.once('closed', () => {
    win = null
    stopWarmUp()
    app.quit()
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  // A film dropped next to the drop area must not replace the app
  const home = devPage ?? pathToFileURL(page).href
  win.webContents.on('will-navigate', (e) => {
    if (!e.url.startsWith(home)) e.preventDefault()
  })
  win.webContents.session.setPermissionRequestHandler((_contents, _permission, allow) => allow(false))
  void (devPage ? win.loadURL(devPage) : win.loadFile(page))
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  const invited = (args: readonly string[]): boolean => {
    const room = roomIn(args)
    if (!room) return false
    log('app', 'an invite was clicked')
    runner.handle({ type: 'invited', room })
    return true
  }
  invited(process.argv)
  // Somebody opens Sofa again, or clicks on an invite. The new one ends at once, and tells this one
  app.on('second-instance', (_, args) => {
    if (invited(args)) return
    if (win?.isMinimized()) win.restore()
    win?.focus()
  })
  process.on('uncaughtException', (e) => log('problem', e.stack ?? String(e)))
  process.on('unhandledRejection', (e) => log('problem', String(e)))
  app.on('window-all-closed', () => app.quit())

  // Leave the room properly first: the others then see "left", not "lost connection"
  let goodbye = false
  app.on('before-quit', (e) => {
    if (goodbye) return
    e.preventDefault()
    goodbye = true
    void runner.close().finally(() => app.quit())
  })

  void app.whenReady().then(() => {
    log('app', `Sofa ${app.getVersion()} starts on ${process.platform}`)
    speak(spoken())
    Menu.setApplicationMenu(null)
    listen()
    openWindow()
    if (app.isPackaged) introduceAppImage().catch((e: unknown) => log('problem', `could not register the links: ${String(e)}`))
  })
}
