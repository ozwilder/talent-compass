import writeExcelFile from 'write-excel-file/browser'
import type { SheetData } from 'write-excel-file/browser'
import type { ActionItem } from './electron'
import type { Person, Profile } from './workbook'
import { tenureMonthsFor } from './tenure'

const header = (value: string) => ({
  value,
  fontWeight: 'bold' as const,
  backgroundColor: '#6654C7',
  textColor: '#FFFFFF',
})

const sheet = (headers: string[], rows: (string | number | boolean | null)[][]): SheetData => [
  headers.map(header),
  ...rows,
]

export async function exportTalentWorkbook(people: Person[], profiles: Record<number, Profile>, actionItems: ActionItem[]) {
  const today = new Date().toISOString().slice(0, 10)
  const employeeKey = (person: Person) => `TC-${String(person.id).padStart(3, '0')}`
  const score = (profile: Profile, dimension: string) =>
    profile.assessment.find(item => item.dimension === dimension)?.current ?? 0

  const employees = people.map(person => [
    employeeKey(person),
    person.name,
    person.initials,
    person.role,
    person.discipline,
    person.level.match(/\d{2}/)?.[0] ?? '',
    tenureMonthsFor(person) ?? '',
    person.positionStartDate ?? '',
    person.lastRewardPercent ?? '',
    person.status,
    person.accent,
    '',
    true,
  ])

  const assessments = people.map(person => {
    const profile = profiles[person.id]
    return [
      `AS-${person.id}`,
      employeeKey(person),
      'Current',
      score(profile, 'NPF'),
      score(profile, 'Clarity'),
      score(profile, 'Strategy'),
      score(profile, 'Quality'),
      score(profile, 'Help Other'),
      score(profile, 'Build on Other'),
      score(profile, 'Delivery'),
      profile.readiness,
      today,
    ]
  })

  const evidence: (string | number | null)[][] = []
  people.forEach(person => {
    const profile = profiles[person.id]
    const employeeId = employeeKey(person)
    const editableEntries = profile.feedbackEntries ?? []
    editableEntries.forEach(entry => {
      const category = entry.classification === 'positive'
        ? 'Positive impact'
        : entry.classification === 'improve'
          ? 'Area for improvement'
          : 'Promotion case'
      evidence.push([entry.id, employeeId, entry.date, category, entry.score === null ? '' : entry.category.toLowerCase(), entry.score, entry.description])
    })
    const categories = [
      ['Positive impact', profile.positive],
      ['Area for improvement', profile.improve],
      ['Promotion case', profile.promotion],
    ] as const
    categories.forEach(([category, items]) => items.filter(description =>
      !editableEntries.some(entry => entry.description === description)).forEach((description, index) => {
      evidence.push([`EV-${person.id}-${category}-${index + 1}`, employeeId, today, category, '', null, description])
    }))
    profile.assessment.forEach(item => {
      const capturedCount = editableEntries.filter(entry => entry.category === item.dimension).length
      for (let index = capturedCount; index < item.evidence; index += 1) {
        evidence.push([`EV-${person.id}-${item.dimension}-${index + 1}`, employeeId, today, 'Supporting evidence', item.dimension.toLowerCase(), null, ''])
      }
    })
  })

  const goals: (string | number)[][] = []
  const actionRows: (string | number)[][] = []
  people.forEach(person => {
    const employeeId = employeeKey(person)
    const [complete, total] = person.goals.split(' of ').map(Number)
    for (let index = 0; index < total; index += 1) {
      goals.push([`GO-${person.id}-${index + 1}`, employeeId, 'Current', `Goal ${index + 1}`, index < complete ? 100 : 0, index < complete ? 'Completed' : 'Not started'])
    }
  })
  actionItems.forEach(action => {
    const person = people.find(candidate => candidate.id === action.employeeId)
    if (!person) return
    actionRows.push([
      action.id,
      employeeKey(person),
      action.enteredBy === 'manager' ? 'Manager' : 'Employee',
      action.description,
      action.dueDate,
      action.enteredAt.slice(0, 10),
      action.status === 'in_progress'
        ? 'In progress'
        : action.status[0].toUpperCase() + action.status.slice(1),
    ])
  })

  await writeExcelFile([
    {
      sheet: 'Employees',
      data: sheet(['employee_id', 'full_name', 'initials', 'role', 'discipline', 'current_level', 'tenure_months', 'position_start_date', 'last_reward_percent', 'connect_status', 'accent', 'photo_file', 'active'], employees),
      stickyRowsCount: 1,
    },
    {
      sheet: 'Assessments',
      data: sheet(['assessment_id', 'employee_id', 'review_period', 'score_npf', 'score_clarity', 'score_strategy', 'score_quality', 'score_help_other', 'score_build_on_other', 'score_delivery', 'promotion_readiness', 'last_updated'], assessments),
      stickyRowsCount: 1,
    },
    {
      sheet: 'Evidence',
      data: sheet(['evidence_id', 'employee_id', 'date', 'category', 'factor', 'score', 'description'], evidence),
      stickyRowsCount: 1,
    },
    {
      sheet: 'Goals',
      data: sheet(['goal_id', 'employee_id', 'review_period', 'goal', 'progress', 'status'], goals),
      stickyRowsCount: 1,
    },
    {
      sheet: 'Actions',
      data: sheet(['action_id', 'employee_id', 'owner_type', 'action', 'due_date', 'entered_date', 'status'], actionRows),
      stickyRowsCount: 1,
    },
  ], { fontFamily: 'Arial', fontSize: 10 }).toFile(`talent-compass-export-${today}.xlsx`)
}
