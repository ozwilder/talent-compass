import type { Person, Profile } from './workbook'

export type TalentSnapshot = {
  people: Person[]
  profiles: Record<number, Profile>
}

declare global {
  interface Window {
    talentCompass?: {
      loadSnapshot: () => Promise<TalentSnapshot | null>
      saveSnapshot: (snapshot: TalentSnapshot) => Promise<void>
      backupDatabase: () => Promise<string | null>
      connectionInfo: () => Promise<{ databasePath: string; configPath: string }>
      exportEmployeePdf: (employeeName: string) => Promise<string | null>
    }
  }
}
