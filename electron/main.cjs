const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron')
const { copyFileSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs')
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
  ipcMain.handle('recommendations:documents:list', (_event, employeeId) =>
    store.listRecommendationDocuments(employeeId))
  ipcMain.handle('recommendations:documents:add', async (_event, employeeId) => {
    const result = await dialog.showOpenDialog({
      title: 'Add recommendation document',
      properties: ['openFile'],
      filters: [
        { name: 'Recommendation documents', extensions: ['pdf', 'doc', 'docx'] },
      ],
    })
    if (result.canceled || !result.filePaths[0]) return null
    const filePath = result.filePaths[0]
    const fileData = readFileSync(filePath)
    if (fileData.length > 20 * 1024 * 1024) {
      throw new Error('Recommendation documents must be 20 MB or smaller.')
    }
    const extension = path.extname(filePath).toLowerCase()
    const mimeTypes = {
      '.pdf': 'application/pdf',
      '.doc': 'application/msword',
      '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    }
    return store.addRecommendationDocument(employeeId, {
      fileName: path.basename(filePath),
      mimeType: mimeTypes[extension] ?? 'application/octet-stream',
      fileData,
    })
  })
  ipcMain.handle('recommendations:documents:open', async (_event, documentId) => {
    const document = store.getRecommendationDocument(documentId)
    const documentDirectory = path.join(app.getPath('temp'), 'talent-compass-recommendations')
    mkdirSync(documentDirectory, { recursive: true })
    const safeName = document.fileName.replace(/[^a-zA-Z0-9._-]+/g, '-')
    const filePath = path.join(documentDirectory, `${document.id}-${safeName}`)
    writeFileSync(filePath, document.fileData)
    const error = await shell.openPath(filePath)
    if (error) throw new Error(`The recommendation document could not be opened: ${error}`)
  })
  ipcMain.handle('recommendations:documents:delete', (_event, documentId) =>
    store.deleteRecommendationDocument(documentId))
  ipcMain.handle('recommendations:recommenders:list', (_event, employeeId) =>
    store.listRecommenders(employeeId))
  ipcMain.handle('recommendations:recommenders:save', (_event, recommender) =>
    store.saveRecommender(recommender))
  ipcMain.handle('recommendations:recommenders:delete', (_event, recommenderId) =>
    store.deleteRecommender(recommenderId))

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
