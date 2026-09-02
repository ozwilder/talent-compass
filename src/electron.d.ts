import type { Person, Profile } from './workbook'

export type ActionItem = {
  id: string
  employeeId: number
  description: string
  dueDate: string
  enteredAt: string
  status: 'open' | 'in_progress' | 'completed'
  enteredBy: 'manager' | 'employee'
}

export type ActionInput = Omit<ActionItem, 'id' | 'enteredAt'> & {
  id?: string
}

export type WorkIqEmployee = {
  firstName: string
  lastName: string
  level: string | null
  tenureAtLevelMonths: number | null
}

export type TalentSnapshot = {
  people: Person[]
  profiles: Record<number, Profile>
}

declare global {
  interface Window {
    talentCompass?: {
      loadSnapshot: () => Promise<TalentSnapshot | null>
      saveSnapshot: (snapshot: TalentSnapshot) => Promise<void>
      listActions: () => Promise<ActionItem[]>
      saveAction: (action: ActionInput) => Promise<ActionItem>
      replaceActionsFromSnapshot: (snapshot: TalentSnapshot) => Promise<ActionItem[]>
      retrieveDirectReports: () => Promise<WorkIqEmployee[]>
      backupDatabase: () => Promise<string | null>
      connectionInfo: () => Promise<{ databasePath: string; configPath: string }>
      exportEmployeePdf: (employeeName: string) => Promise<string | null>
    }
  }
}
