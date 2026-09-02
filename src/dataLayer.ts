import type { ActionInput, TalentSnapshot } from './electron'

const desktopApi = () => {
  if (!window.talentCompass) {
    throw new Error('SQLite storage is available only in the Talent Compass desktop application.')
  }
  return window.talentCompass
}

export const talentData = {
  load: () => desktopApi().loadSnapshot(),
  save: (snapshot: TalentSnapshot) => desktopApi().saveSnapshot(snapshot),
  listActions: () => desktopApi().listActions(),
  saveAction: (action: ActionInput) => desktopApi().saveAction(action),
  replaceActionsFromSnapshot: (snapshot: TalentSnapshot) => desktopApi().replaceActionsFromSnapshot(snapshot),
  retrieveDirectReports: () => desktopApi().retrieveDirectReports(),
  backup: () => desktopApi().backupDatabase(),
  connectionInfo: () => desktopApi().connectionInfo(),
  exportEmployeePdf: (employeeName: string) => desktopApi().exportEmployeePdf(employeeName),
}
