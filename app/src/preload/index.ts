import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import { channels as c } from '../shared/channels.ts'
import type { AppState, SofaApi } from '../shared/types.ts'

const api: SofaApi = {
  language: process.argv.includes('--sofa-language=de') ? 'de' : 'en',
  getProfile: () => ipcRenderer.invoke(c.getProfile),
  newRoomName: () => ipcRenderer.invoke(c.newRoomName),
  chooseVideo: () => ipcRenderer.invoke(c.chooseVideo),
  // The path goes straight to the main process, the window never sees it
  useDroppedVideo: (file) => ipcRenderer.invoke(c.useVideo, webUtils.getPathForFile(file)),
  takeSeat: (profile) => ipcRenderer.invoke(c.takeSeat, profile),
  press: (button) => ipcRenderer.send(c.press, button),
  startWithout: () => ipcRenderer.send(c.startWithout),
  startOver: () => ipcRenderer.send(c.startOver),
  react: (kind) => ipcRenderer.send(c.react, kind),
  pickTheme: (theme) => ipcRenderer.send(c.pickTheme, theme),
  setLight: (on) => ipcRenderer.send(c.setLight, on),
  setLanguage: (language) => ipcRenderer.send(c.setLanguage, language),
  wish: (wish) => ipcRenderer.send(c.wish, wish),
  poke: (id) => ipcRenderer.send(c.poke, id),
  stretchBreak: (longer) => ipcRenderer.send(c.stretchBreak, longer),
  answerInvite: (go) => ipcRenderer.send(c.answerInvite, go),
  findNext: () => ipcRenderer.invoke(c.findNext),
  leave: () => ipcRenderer.send(c.leave),
  retry: () => ipcRenderer.send(c.retry),
  dismiss: () => ipcRenderer.send(c.dismiss),
  copyInvite: () => ipcRenderer.invoke(c.copyInvite),
  openLogFolder: () => ipcRenderer.send(c.openLogFolder),
  saveReport: () => ipcRenderer.invoke(c.saveReport),
  getUpdate: () => ipcRenderer.invoke(c.getUpdate),
  openDownload: () => ipcRenderer.send(c.openDownload),
  onState(listener) {
    const onMessage = (_: IpcRendererEvent, state: AppState): void => listener(state)
    ipcRenderer.on(c.state, onMessage)
    void ipcRenderer.invoke(c.getState).then(listener)
    return () => ipcRenderer.off(c.state, onMessage)
  },
}

contextBridge.exposeInMainWorld('sofa', api)
