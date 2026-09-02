const { app, BrowserWindow, dialog, ipcMain } = require('electron')
const { copyFileSync, writeFileSync } = require('node:fs')
const path = require('node:path')
const { loadConfig } = require('./config.cjs')
const { retrieveDirectReports } = require('./copilot-workiq.cjs')
const { TalentCompassStore } = require('./data-store.cjs')

let store
let connectionConfig

function registerStorageHandlers() {
  ipcMain.handle('storage:load', () => store.loadSnapshot())
  ipcMain.handle('storage:save', (_event, snapshot) => store.saveSnapshot(snapshot))
  ipcMain.handle('actions:list', () => store.listActions())
  ipcMain.handle('actions:save', (_event, action) => store.saveAction(action))
  ipcMain.handle('actions:replace-from-snapshot', (_event, snapshot) => store.replaceActionsFromSnapshot(snapshot))
  ipcMain.handle('workiq:direct-reports', () => retrieveDirectReports())
  ipcMain.handle('storage:connection-info', () => ({
    databasePath: connectionConfig.databasePath,
    configPath: connectionConfig.configPath,
  }))

  ipcMain.handle('storage:backup', async () => {
    const result = await dialog.showSaveDialog({
      title: 'Back up Talent Compass data',
      defaultPath: `talent-compass-backup-${new Date().toISOString().slice(0, 10)}.db`,
      filters: [{ name: 'SQLite database', extensions: ['db'] }],
    })
    if (result.canceled || !result.filePath) return null
    store.checkpoint()
    copyFileSync(connectionConfig.databasePath, result.filePath)
    return result.filePath
  })

  ipcMain.handle('report:export-pdf', async (event, employeeName) => {
    const safeName = String(employeeName)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'employee'
    const result = await dialog.showSaveDialog({
      title: 'Save employee snapshot',
      defaultPath: `${safeName}-talent-snapshot.pdf`,
      filters: [{ name: 'PDF document', extensions: ['pdf'] }],
    })
    if (result.canceled || !result.filePath) return null

    const pdf = await event.sender.printToPDF({
      displayHeaderFooter: false,
      pageSize: 'A4',
      preferCSSPageSize: true,
      printBackground: true,
    })
    writeFileSync(result.filePath, pdf)
    return result.filePath
  })
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 900,
    minHeight: 650,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  if (app.isPackaged || process.argv.includes('--dist')) {
    window.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  } else {
    window.loadURL('http://127.0.0.1:5173')
  }
}

app.whenReady().then(() => {
  connectionConfig = loadConfig(app)
  store = new TalentCompassStore(connectionConfig)
  registerStorageHandlers()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  store?.close()
})
