const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('talentCompass', {
  loadSnapshot: () => ipcRenderer.invoke('storage:load'),
  saveSnapshot: snapshot => ipcRenderer.invoke('storage:save', snapshot),
  listActions: () => ipcRenderer.invoke('actions:list'),
  saveAction: action => ipcRenderer.invoke('actions:save', action),
  replaceActionsFromSnapshot: snapshot => ipcRenderer.invoke('actions:replace-from-snapshot', snapshot),
  retrieveDirectReports: () => ipcRenderer.invoke('workiq:direct-reports'),
  backupDatabase: () => ipcRenderer.invoke('storage:backup'),
  connectionInfo: () => ipcRenderer.invoke('storage:connection-info'),
  exportEmployeePdf: employeeName => ipcRenderer.invoke('report:export-pdf', employeeName),
})
