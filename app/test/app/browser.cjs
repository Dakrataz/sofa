// A plain window that stands in for a browser
const { app, BrowserWindow } = require('electron')
void app.whenReady().then(() => new BrowserWindow({ width: 1100, height: 900, webPreferences: { sandbox: true } }).loadURL('about:blank'))
app.on('window-all-closed', () => app.quit())
