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

export type RecommendationDocument = {
  id: string
  employeeId: number
  fileName: string
  mimeType: string
  sizeBytes: number
  uploadedAt: string
}

export type Recommender = {
  id: string
  employeeId: number
  fullName: string
  title: string
  createdAt: string
  updatedAt: string
}

export type RecommenderInput = Pick<Recommender, 'employeeId' | 'fullName' | 'title'> & {
  id?: string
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
      listRecommendationDocuments: (employeeId: number) => Promise<RecommendationDocument[]>
      addRecommendationDocument: (employeeId: number) => Promise<RecommendationDocument | null>
      openRecommendationDocument: (documentId: string) => Promise<void>
      deleteRecommendationDocument: (documentId: string) => Promise<void>
      listRecommenders: (employeeId: number) => Promise<Recommender[]>
      saveRecommender: (recommender: RecommenderInput) => Promise<Recommender>
      deleteRecommender: (recommenderId: string) => Promise<void>
    }
  }
}
