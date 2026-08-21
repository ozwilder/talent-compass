import writeExcelFile from 'write-excel-file/browser'
import type { SheetData } from 'write-excel-file/browser'
import type { Person, Profile } from './workbook'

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

export async function exportTalentWorkbook(people: Person[], profiles: Record<number, Profile>) {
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
    Number(person.level.replace(/\D/g, '')),
    person.tenureMonths,
    person.lastRewardPercent,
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
      score(profile, 'NPS'),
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
  const actions: (string | number)[][] = []
  people.forEach(person => {
    const employeeId = employeeKey(person)
    const [complete, total] = person.goals.split(' of ').map(Number)
    for (let index = 0; index < total; index += 1) {
      goals.push([`GO-${person.id}-${index + 1}`, employeeId, 'Current', `Goal ${index + 1}`, index < complete ? 100 : 0, index < complete ? 'Completed' : 'Not started'])
    }
    const profile = profiles[person.id]
    const actionGroups: Array<[string, string[][]]> = [
      ['Employee', profile.employeeActions],
      ['Manager', profile.managerCommitments],
    ]
    actionGroups.forEach(([owner, items]) => items.forEach((item, index) => {
      actions.push([`AC-${person.id}-${owner}-${index + 1}`, employeeId, owner, item[0], item[1], item[2]])
    }))
  })

  await writeExcelFile([
    {
      sheet: 'Employees',
      data: sheet(['employee_id', 'full_name', 'initials', 'role', 'discipline', 'current_level', 'tenure_months', 'last_reward_percent', 'connect_status', 'accent', 'photo_file', 'active'], employees),
      stickyRowsCount: 1,
    },
    {
      sheet: 'Assessments',
      data: sheet(['assessment_id', 'employee_id', 'review_period', 'score_nps', 'score_clarity', 'score_strategy', 'score_quality', 'score_help_other', 'score_build_on_other', 'score_delivery', 'promotion_readiness', 'last_updated'], assessments),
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
      data: sheet(['action_id', 'employee_id', 'owner_type', 'action', 'due_date', 'status'], actions),
      stickyRowsCount: 1,
    },
  ], { fontFamily: 'Arial', fontSize: 10 }).toFile(`talent-compass-export-${today}.xlsx`)
}
