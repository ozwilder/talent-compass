import readXlsxFile from 'read-excel-file/browser'
import { positionStartDateForMonths } from './tenure'

export type Person = {
  id: number
  name: string
  initials: string
  role: string
  level: string
  tenureMonths: number | null
  positionStartDate?: string
  lastRewardPercent: 0 | 70 | 100 | 140 | 200 | null
  discipline: string
  status: 'On track' | 'Needs attention' | 'Connect due' | 'Not available'
  goals: string
  actions: number
  updated: string
  accent: string
  photoUrl?: string
}

export type Profile = {
  assessment: { dimension: string; current: number; next: number; evidence: number; label: string }[]
  positive: string[]
  improve: string[]
  promotion: string[]
  feedbackEntries?: FeedbackEntry[]
  readiness: 'Not assessed' | 'Developing evidence' | 'Evidence supports readiness'
  employeeActions: string[][]
  managerCommitments: string[][]
}

export type FeedbackEntry = {
  id: string
  classification: 'positive' | 'improve' | 'promotion'
  category: string
  description: string
  score: number | null
  date: string
}

type Cell = string | number | boolean | Date | null
type RecordRow = Record<string, Cell>

const requiredSheets = ['Employees', 'Assessments', 'Evidence', 'Goals', 'Actions']
const dimensions = [
  ['NPF', 'score_npf', 'npf'],
  ['Clarity', 'score_clarity', 'clarity'],
  ['Strategy', 'score_strategy', 'strategy'],
  ['Quality', 'score_quality', 'quality'],
  ['Help Other', 'score_help_other', 'help other'],
  ['Build on Other', 'score_build_on_other', 'build on other'],
  ['Delivery', 'score_delivery', 'delivery'],
] as const
const legacyScoreFields: Partial<Record<(typeof dimensions)[number][1], string>> = {
  score_npf: 'score_nps',
}
const legacyFactors: Record<string, string> = {
  nps: 'npf',
}
const accents = ['#7867d9', '#268f83', '#bd6a37', '#5072ad', '#9b5e91', '#487f9e', '#a66b55']

const text = (value: Cell | undefined) => value == null ? '' : value instanceof Date
  ? value.toISOString().slice(0, 10)
  : String(value).trim()

const number = (value: Cell | undefined, fallback = 0) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

const displayDate = (value: Cell | undefined) => {
  if (value instanceof Date) return value.toLocaleDateString('en-US', { month: 'short', day: '2-digit' })
  const parsed = new Date(text(value))
  return Number.isNaN(parsed.getTime()) ? text(value) || 'Not set' : parsed.toLocaleDateString('en-US', { month: 'short', day: '2-digit' })
}

const rowsToRecords = (rows: Cell[][]) => {
  const headers = rows[0]?.map(cell => text(cell).toLowerCase()) ?? []
  return rows.slice(1)
    .filter(row => row.some(cell => cell !== null && text(cell) !== ''))
    .map(row => Object.fromEntries(headers.map((header, index) => [header, row[index] ?? null])) as RecordRow)
}

const readPhoto = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => typeof reader.result === 'string'
    ? resolve(reader.result)
    : reject(new Error(`Photo ${file.name} could not be read.`))
  reader.onerror = () => reject(new Error(`Photo ${file.name} could not be read.`))
  reader.readAsDataURL(file)
})

const validScore = (value: Cell | undefined, field: string, employeeId: string) => {
  const score = number(value, Number.NaN)
  if (!Number.isFinite(score) || score < 0 || score > 5) {
    throw new Error(`${field} for ${employeeId} must be a number from 0 to 5.`)
  }
  return score
}

export async function importTalentWorkbook(file: File, photoFiles: File[]) {
  const workbook = await readXlsxFile(file)
  const sheetNames = workbook.map(sheet => sheet.sheet)
  const missing = requiredSheets.filter(sheet => !sheetNames.includes(sheet))
  if (missing.length) throw new Error(`Workbook is missing required sheets: ${missing.join(', ')}.`)

  const sheetEntries = requiredSheets.map(sheetName => {
    const worksheet = workbook.find(sheet => sheet.sheet === sheetName)!
    return [sheetName, rowsToRecords(worksheet.data as Cell[][])] as const
  })
  const sheets = Object.fromEntries(sheetEntries) as Record<string, RecordRow[]>
  const photoMap = new Map(await Promise.all(photoFiles.map(async photo =>
    [photo.name.toLowerCase(), await readPhoto(photo)] as const)))
  const employeeRows = sheets.Employees.filter(row => text(row.active).toLowerCase() !== 'false')

  if (!employeeRows.length) throw new Error('The Employees sheet has no active employee rows.')

  const people: Person[] = []
  const profiles: Record<number, Profile> = {}

  employeeRows.forEach((employee, index) => {
    const employeeId = text(employee.employee_id)
    if (!employeeId) throw new Error(`Employees row ${index + 2} is missing employee_id.`)
    if (employeeRows.findIndex(row => text(row.employee_id) === employeeId) !== index) {
      throw new Error(`Duplicate employee_id found: ${employeeId}.`)
    }

    const assessmentRows = sheets.Assessments.filter(row => text(row.employee_id) === employeeId)
    const assessment = assessmentRows.at(-1)
    if (!assessment) throw new Error(`No assessment found for employee_id ${employeeId}.`)

    const evidenceRows = sheets.Evidence.filter(row => text(row.employee_id) === employeeId)
    const goalRows = sheets.Goals.filter(row => text(row.employee_id) === employeeId)
    const actionRows = sheets.Actions.filter(row => text(row.employee_id) === employeeId)
    const fullName = text(employee.full_name)
    const initials = text(employee.initials) || fullName.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()
    const photo = photoMap.get(text(employee.photo_file).toLowerCase())
    const statusText = text(employee.connect_status)
    const status: Person['status'] = statusText === 'Needs attention' || statusText === 'Connect due' || statusText === 'Not available'
      ? statusText
      : 'On track'
    const completedGoals = goalRows.filter(row => ['complete', 'completed'].includes(text(row.status).toLowerCase())).length
    const tenureMonths = text(employee.tenure_months) ? number(employee.tenure_months, Number.NaN) : null
    const suppliedPositionStartDate = text(employee.position_start_date)
    const lastRewardPercent = text(employee.last_reward_percent) ? number(employee.last_reward_percent, Number.NaN) : null
    if (tenureMonths !== null && (!Number.isInteger(tenureMonths) || tenureMonths < 0)) {
      throw new Error(`tenure_months for ${employeeId} must be a non-negative whole number.`)
    }
    if (lastRewardPercent !== null && ![0, 70, 100, 140, 200].includes(lastRewardPercent)) {
      throw new Error(`last_reward_percent for ${employeeId} must be 0, 70, 100, 140, or 200.`)
    }
    if (suppliedPositionStartDate &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(suppliedPositionStartDate) ||
        Number.isNaN(new Date(`${suppliedPositionStartDate}T00:00:00`).getTime()))) {
      throw new Error(`position_start_date for ${employeeId} must be a valid YYYY-MM-DD date.`)
    }

    const id = index + 1
    people.push({
      id,
      name: fullName || `Employee ${id}`,
      initials,
      role: text(employee.role),
      level: text(employee.current_level) ? `Level ${text(employee.current_level)}` : 'Level not available',
      tenureMonths,
      positionStartDate: suppliedPositionStartDate ||
        (tenureMonths === null ? undefined : positionStartDateForMonths(tenureMonths)),
      lastRewardPercent: lastRewardPercent as Person['lastRewardPercent'],
      discipline: text(employee.discipline),
      status,
      goals: `${completedGoals} of ${goalRows.length}`,
      actions: actionRows.filter(row => !['complete', 'completed'].includes(text(row.status).toLowerCase())).length,
      updated: displayDate(assessment.last_updated),
      accent: text(employee.accent) || accents[index % accents.length],
      photoUrl: photo,
    })

    const categorizedEvidence = (category: string) => evidenceRows
      .filter(row => text(row.category).toLowerCase() === category)
      .sort((a, b) => {
        const timestamp = (value: Cell | undefined) => {
          if (value instanceof Date) return value.getTime()
          const parsed = Date.parse(text(value))
          return Number.isNaN(parsed) ? 0 : parsed
        }
        return timestamp(b.date) - timestamp(a.date)
      })
      .map(row => text(row.description))
      .filter(Boolean)
    const feedbackEntries = evidenceRows.reduce<FeedbackEntry[]>((entries, row, evidenceIndex) => {
      const category = text(row.category).toLowerCase()
      const classification = category === 'positive impact'
        ? 'positive'
        : category === 'area for improvement'
          ? 'improve'
          : category === 'promotion case' || category === 'promotion evidence'
            ? 'promotion'
            : null
      if (!classification || !text(row.description)) return entries
      if (classification === 'promotion') {
        entries.push({
          id: text(row.evidence_id) || `${employeeId}-evidence-${evidenceIndex + 1}`,
          classification,
          category: 'Promotion evidence',
          description: text(row.description),
          score: null,
          date: text(row.date),
        })
        return entries
      }
      const factor = legacyFactors[text(row.factor).toLowerCase()] ?? text(row.factor).toLowerCase()
      const dimension = dimensions.find(([, , sourceFactor]) => sourceFactor === factor)?.[0]
      const evidenceScore = number(row.score, Number.NaN)
      if (!dimension || !Number.isFinite(evidenceScore) || evidenceScore < 0 || evidenceScore > 5) return entries
      entries.push({
        id: text(row.evidence_id) || `${employeeId}-evidence-${evidenceIndex + 1}`,
        classification,
        category: dimension,
        description: text(row.description),
        score: evidenceScore,
        date: text(row.date),
      })
      return entries
    }, [])

    profiles[id] = {
      assessment: dimensions.map(([label, scoreField, factor]) => {
        const legacyScoreField = legacyScoreFields[scoreField]
        const scoreValue = assessment[scoreField] ?? (legacyScoreField ? assessment[legacyScoreField] : undefined)
        const score = validScore(scoreValue, scoreField, employeeId)
        const evidenceCount = evidenceRows.filter(row =>
          (legacyFactors[text(row.factor).toLowerCase()] ?? text(row.factor).toLowerCase()) === factor).length
        return {
          dimension: label,
          current: score,
          next: Math.max(1, score - .7),
          evidence: evidenceCount,
          label: score >= 4 ? 'Frequently exceeds' : score >= 3 ? 'Meets' : 'Partially meets',
        }
      }),
      positive: categorizedEvidence('positive impact').length ? categorizedEvidence('positive impact') : ['No positive-impact evidence added yet.'],
      improve: categorizedEvidence('area for improvement').length ? categorizedEvidence('area for improvement') : ['No improvement evidence added yet.'],
      promotion: categorizedEvidence('promotion case').length ? categorizedEvidence('promotion case') : ['No promotion-case evidence added yet.'],
      feedbackEntries,
      readiness: ['Developing evidence', 'Evidence supports readiness'].includes(text(assessment.promotion_readiness))
        ? text(assessment.promotion_readiness) as Profile['readiness']
        : 'Not assessed',
      employeeActions: actionRows
        .filter(row => text(row.owner_type).toLowerCase() === 'employee')
        .map(row => [text(row.action), displayDate(row.due_date), text(row.status) || 'Not started']),
      managerCommitments: actionRows
        .filter(row => text(row.owner_type).toLowerCase() === 'manager')
        .map(row => [text(row.action), displayDate(row.due_date), text(row.status) || 'Not started']),
    }
  })

  return { people, profiles }
}
