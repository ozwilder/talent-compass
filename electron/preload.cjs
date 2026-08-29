const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('talentCompass', {
  loadSnapshot: () => ipcRenderer.invoke('storage:load'),
  saveSnapshot: snapshot => ipcRenderer.invoke('storage:save', snapshot),
  backupDatabase: () => ipcRenderer.invoke('storage:backup'),
  connectionInfo: () => ipcRenderer.invoke('storage:connection-info'),
  exportEmployeePdf: employeeName => ipcRenderer.invoke('report:export-pdf', employeeName),
})
