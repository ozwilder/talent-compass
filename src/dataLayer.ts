import type { TalentSnapshot } from './electron'

const desktopApi = () => {
  if (!window.talentCompass) {
    throw new Error('SQLite storage is available only in the Talent Compass desktop application.')
  }
  return window.talentCompass
}

export const talentData = {
  load: () => desktopApi().loadSnapshot(),
  save: (snapshot: TalentSnapshot) => desktopApi().saveSnapshot(snapshot),
  backup: () => desktopApi().backupDatabase(),
  connectionInfo: () => desktopApi().connectionInfo(),
  exportEmployeePdf: (employeeName: string) => desktopApi().exportEmployeePdf(employeeName),
}
