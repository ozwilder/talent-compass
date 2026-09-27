import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import {
  Check, ChevronDown, ChevronRight, CircleAlert,
  ClipboardCheck, CloudUpload, Download, FileText, Flag, Home, LayoutDashboard,
  Menu, MessageSquareText, MoreHorizontal, Pencil, Plus, Search,
  ShieldCheck, Sparkles, Target, Trash2, TrendingUp, Upload, Users, X,
} from 'lucide-react'
import {
  PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart,
  ResponsiveContainer, Tooltip,
} from 'recharts'
import './App.css'
import { talentData } from './dataLayer'
import { exportTalentWorkbook } from './exportWorkbook'
import { importTalentWorkbook } from './workbook'
import { positionStartDateForMonths, tenureMonthsFor } from './tenure'
import type {
  ActionInput, ActionItem, RecommendationDocument, Recommender, RecommenderInput, WorkIqEmployee,
} from './electron'
import type { FeedbackEntry, Person, Profile } from './workbook'

const people: Person[] = [
  { id: 1, name: 'Alex Morgan', initials: 'AM', role: 'Senior Product Manager', level: 'Level 64', tenureMonths: 38, lastRewardPercent: 100, discipline: 'Product Management', status: 'On track', goals: '4 of 5', actions: 2, updated: 'Aug 18', accent: '#7867d9' },
  { id: 2, name: 'Jamie Chen', initials: 'JC', role: 'Principal Software Engineer', level: 'Level 65', tenureMonths: 72, lastRewardPercent: 140, discipline: 'Engineering', status: 'Connect due', goals: '3 of 4', actions: 1, updated: 'Aug 12', accent: '#268f83' },
  { id: 3, name: 'Priya Rao', initials: 'PR', role: 'Senior Designer', level: 'Level 63', tenureMonths: 45, lastRewardPercent: 100, discipline: 'Design', status: 'On track', goals: '5 of 5', actions: 0, updated: 'Aug 17', accent: '#bd6a37' },
  { id: 4, name: 'Sam Rivera', initials: 'SR', role: 'Software Engineer II', level: 'Level 62', tenureMonths: 18, lastRewardPercent: 70, discipline: 'Engineering', status: 'Needs attention', goals: '2 of 5', actions: 3, updated: 'Aug 08', accent: '#5072ad' },
  { id: 5, name: 'Taylor Brooks', initials: 'TB', role: 'Product Marketing Manager', level: 'Level 63', tenureMonths: 30, lastRewardPercent: 100, discipline: 'Marketing', status: 'On track', goals: '4 of 4', actions: 1, updated: 'Aug 15', accent: '#9b5e91' },
]

const dimensions = ['NPF', 'Clarity', 'Strategy', 'Quality', 'Help Other', 'Build on Other', 'Delivery']
const employeeAccents = ['#7867d9', '#268f83', '#bd6a37', '#5072ad', '#9b5e91', '#487f9e', '#a66b55']
const pmExpectationsByLevel: Record<number, string> = {
  61: 'Works independently on small-to-medium feature work defined by others. Seeks guidance from more experienced partners, asks the right questions, and prioritizes tasks with support during discovery.',
  62: 'Works independently and proactively on medium-to-large features with little direction. Is highly proficient in some areas, guides others, collaborates efficiently across teams, and can lead a 12-month roadmap for a feature or scope.',
  63: 'Independently leads complex, ambiguous efforts with significant impact and in-team integrations. Influences at M1 level, builds a product-domain vision beyond 12 months, shows early strategic thinking, and supports others through reviews, advice, and mentoring.',
  64: 'Drives a product pillar or area across teams with mid-term influence. Leads major scenarios and features that make a notable business contribution, turns ambiguous cross-pillar requirements into a clear plan, and influences at M2 level.',
  65: 'Creates longer-term impact across groups and disciplines, often through horizontal initiatives. Builds relationships across Microsoft and with third parties, brings Horizon 2 strategic thinking, provides thought leadership and clarity, and mentors senior PMs.',
  66: 'Drives strategic vision across M3 areas and creates practices, approaches, and tools that help the organization execute. Influences VP and CVP leaders with a two-to-three-year horizon, delivers strategic business impact across disciplines, builds healthy partnerships, and shapes team culture.',
  67: 'Operates at partner level, driving strategic vision across disciplines and divisions with impact at MSEC or industry level. Partners with senior leaders to set and execute strategy, shapes key stakeholder decisions, provides expert counsel, and acts as an agent of cultural change.',
}

function expectationForLevel(level: number, discipline: string) {
  if (discipline !== 'Product Management') {
    return `The PMs By Level source does not define ${discipline} expectations for this level.`
  }
  return pmExpectationsByLevel[level] ?? 'No Product Management expectation is available for this level in the PMs By Level source.'
}

type EvidenceInput = {
  category: string
  classification: 'positive' | 'improve' | 'promotion'
  description: string
  score: number | null
  date: string
}

type NoticeTone = 'success' | 'error'
type Notify = (message: string, tone?: NoticeTone) => void

const makeAssessment = (scores: number[], evidence: number[]) => dimensions.map((dimension, index) => ({
  dimension,
  current: scores[index],
  next: Math.max(2.8, scores[index] - .7),
  evidence: evidence[index],
  label: scores[index] >= 4 ? 'Frequently exceeds' : scores[index] >= 3 ? 'Meets' : 'Partially meets',
}))

const normalizeProfiles = (storedProfiles: Record<number, Profile>) => Object.fromEntries(
  Object.entries(storedProfiles).map(([id, profile]) => [id, {
    ...profile,
    assessment: profile.assessment.map(item => ({
      ...item,
      dimension: item.dimension === 'NPS' ? 'NPF' : item.dimension,
    })),
    feedbackEntries: profile.feedbackEntries?.map(entry => ({
      ...entry,
      category: entry.category === 'NPS' ? 'NPF' : entry.category,
    })),
  }]),
) as Record<number, Profile>

const normalizePeople = (storedPeople: Person[]) => storedPeople.map(person => ({
  ...person,
  positionStartDate: person.positionStartDate ??
    (person.tenureMonths === null ? undefined : positionStartDateForMonths(person.tenureMonths)),
}))

const emptyProfile = (): Profile => ({
  assessment: dimensions.map(dimension => ({
    dimension,
    current: 0,
    next: 0,
    evidence: 0,
    label: 'Not assessed',
  })),
  positive: ['No positive-impact evidence added yet.'],
  improve: ['No improvement evidence added yet.'],
  promotion: ['No promotion-case evidence added yet.'],
  feedbackEntries: [],
  readiness: 'Not assessed',
  employeeActions: [],
  managerCommitments: [],
})

const profiles: Record<number, Profile> = {
  1: {
    assessment: makeAssessment([4.2, 4.1, 4.3, 4.0, 3.9, 3.6, 4.4], [5, 6, 8, 6, 4, 3, 7]),
    positive: [
      'Reframed product strategy around customer risk reduction, aligning three partner teams.',
      'Shipped priority workflow two weeks early with strong quality and security outcomes.',
      'Created a planning model now reused across the broader organization.',
    ],
    improve: [
      'Make success measures explicit earlier in the planning cycle.',
      'Delegate execution ownership to create more leverage for the team.',
      'Build a more consistent cadence for documenting stakeholder feedback.',
    ],
    promotion: [
      'Sustained cross-team influence on ambiguous, high-impact initiatives.',
      'Demonstrates next-level scope in strategy and stakeholder alignment.',
      'Gap: broaden evidence of organization-wide talent development.',
    ],
    readiness: 'Developing evidence',
    employeeActions: [['Define H1 outcome measures', 'Aug 28', 'In progress'], ['Request partner feedback', 'Sep 04', 'Not started']],
    managerCommitments: [['Create leadership opportunity', 'Aug 25', 'In progress'], ['Schedule next-level role review', 'Sep 10', 'Not started']],
  },
  2: {
    assessment: makeAssessment([3.8, 3.7, 4.2, 4.6, 4.1, 3.8, 4.4], [5, 5, 7, 9, 6, 4, 8]),
    positive: [
      'Reduced service incidents by 31% through a multi-quarter reliability program.',
      'Led the security review for a high-risk platform migration with no launch blockers.',
      'Mentored four engineers and established reusable incident-response practices.',
    ],
    improve: [
      'Translate deep technical decisions into clearer executive-level narratives.',
      'Expand influence from the immediate engineering group to adjacent product areas.',
      'Create stronger evidence of applied AI experimentation.',
    ],
    promotion: [
      'Consistently owns technically ambiguous work at broad organizational scope.',
      'Strong evidence in quality, security, and engineering leadership.',
      'Gap: demonstrate sustained strategic influence outside the core platform.',
    ],
    readiness: 'Developing evidence',
    employeeActions: [['Publish reliability strategy', 'Aug 27', 'In progress'], ['Lead cross-org architecture forum', 'Sep 15', 'Not started']],
    managerCommitments: [['Secure executive presentation slot', 'Aug 29', 'In progress'], ['Identify AI engineering sponsor', 'Sep 05', 'Not started']],
  },
  3: {
    assessment: makeAssessment([4.1, 4.5, 4.0, 4.4, 4.3, 4.2, 4.0], [6, 8, 6, 8, 7, 6, 5]),
    positive: [
      'Simplified a complex security workflow, improving task completion in usability studies.',
      'Built a shared design system pattern adopted by three product areas.',
      'Used AI-assisted prototyping to shorten concept validation from weeks to days.',
    ],
    improve: [
      'Increase measurable post-launch evidence beyond qualitative customer feedback.',
      'Build more direct partnership with engineering during early feasibility work.',
      'Strengthen security-specific design evidence for the current cycle.',
    ],
    promotion: [
      'Creates leverage through reusable patterns and cross-team design leadership.',
      'Strong next-level evidence in craft, learning, and organizational influence.',
      'Gap: connect design outcomes to sustained business measures over time.',
    ],
    readiness: 'Evidence supports readiness',
    employeeActions: [['Define adoption telemetry', 'Aug 31', 'In progress'], ['Document design-system impact', 'Sep 07', 'Not started']],
    managerCommitments: [['Arrange portfolio calibration', 'Aug 26', 'In progress'], ['Collect partner testimonials', 'Sep 02', 'Not started']],
  },
  4: {
    assessment: makeAssessment([2.8, 2.6, 2.9, 2.8, 3.1, 3.0, 2.7], [3, 2, 3, 4, 3, 2, 3]),
    positive: [
      'Completed two reliability improvements and applied lessons from incident reviews.',
      'Responds constructively to coaching and has increased test coverage for owned services.',
      'Completed required security learning and shared notes with the team.',
    ],
    improve: [
      'Improve delivery predictability by raising blockers earlier.',
      'Own feature outcomes end-to-end rather than focusing only on assigned tasks.',
      'Develop clearer written communication for design and operational decisions.',
    ],
    promotion: [
      'Promotion is not currently being assessed.',
      'Priority is consistent current-level delivery and end-to-end ownership.',
      'Revisit after sustained progress against the active development plan.',
    ],
    readiness: 'Not assessed',
    employeeActions: [['Create weekly delivery plan', 'Aug 22', 'In progress'], ['Lead next service review', 'Aug 30', 'Not started'], ['Draft ownership growth plan', 'Sep 03', 'Not started']],
    managerCommitments: [['Provide weekly coaching', 'Aug 21', 'In progress'], ['Clarify ownership boundaries', 'Aug 23', 'In progress']],
  },
  5: {
    assessment: makeAssessment([4.0, 3.6, 3.8, 3.7, 3.5, 4.1, 4.2], [7, 4, 5, 5, 4, 7, 7]),
    positive: [
      'Led an integrated launch that exceeded qualified-pipeline expectations by 18%.',
      'Built AI-assisted content workflows that improved campaign turnaround time.',
      'Created a customer evidence library reused across sales and product teams.',
    ],
    improve: [
      'Increase influence on upstream product strategy, not only launch execution.',
      'Create a repeatable approach for measuring long-term campaign impact.',
      'Add stronger security positioning evidence to the next launch plan.',
    ],
    promotion: [
      'Strong current-level execution with emerging evidence of broader influence.',
      'Demonstrates next-level learning agility and AI-enabled operational leverage.',
      'Gap: sustained ownership of cross-organizational product strategy.',
    ],
    readiness: 'Developing evidence',
    employeeActions: [['Publish campaign impact model', 'Sep 01', 'In progress'], ['Join product planning review', 'Sep 06', 'Not started']],
    managerCommitments: [['Sponsor strategy workstream', 'Aug 28', 'Not started'], ['Connect with security PMM lead', 'Sep 02', 'Not started']],
  },
}

const nav = [
  { id: 'overview', label: 'Team overview', icon: LayoutDashboard },
  { id: 'actions', label: 'Actions', icon: ClipboardCheck },
  { id: 'import', label: 'Data ingestion', icon: CloudUpload },
]

function Avatar({ person, large = false }: { person: Person; large?: boolean }) {
  return <div className={`avatar ${large ? 'avatar-large' : ''}`} style={{ background: person.accent }}>
    {person.photoUrl ? <img src={person.photoUrl} alt="" /> : person.initials}
  </div>
}

function goalCompletion(value: string) {
  const [complete, total] = value.split(' of ').map(Number)
  return total > 0 ? Math.round(complete / total * 100) : 0
}

function goalsNeedReview(value: string) {
  const [complete, total] = value.split(' of ').map(Number)
  return total > 0 && complete < total
}

const formatActionDate = (value: string) => {
  const parsed = new Date(`${value.slice(0, 10)}T00:00:00`)
  return Number.isNaN(parsed.getTime())
    ? value
    : parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

const actionStatusLabels: Record<ActionItem['status'], string> = {
  open: 'Open',
  in_progress: 'In progress',
  completed: 'Completed',
}

const employeeNameKey = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ')

const normalizeWorkIqLevel = (value: string) => {
  const level = value.match(/\d{2}/)?.[0]
  return level ? `Level ${level}` : value
}

const formatLevel = (value: string) => {
  const level = value.match(/\d{2}/)?.[0]
  return level ? `L${level}` : 'Not available'
}

function App() {
  const [team, setTeam] = useState<Person[]>(people)
  const [profileData, setProfileData] = useState<Record<number, Profile>>(profiles)
  const [actionItems, setActionItems] = useState<ActionItem[]>([])
  const [active, setActive] = useState('overview')
  const [selected, setSelected] = useState<Person | null>(null)
  const [query, setQuery] = useState('')
  const [importOpen, setImportOpen] = useState(false)
  const [evidenceOpen, setEvidenceOpen] = useState(false)
  const [tenureOpen, setTenureOpen] = useState(false)
  const [categoryOpen, setCategoryOpen] = useState<string | null>(null)
  const [toast, setToast] = useState<{ message: string; tone: NoticeTone } | null>(null)
  const [mobileNav, setMobileNav] = useState(false)
  const [fileName, setFileName] = useState('')
  const [workbookFile, setWorkbookFile] = useState<File | null>(null)
  const [photoFiles, setPhotoFiles] = useState<File[]>([])

  useEffect(() => {
    let mounted = true
    const loadStoredData = async () => {
      try {
        const stored = await talentData.load()
        if (!mounted) return
        if (stored) {
          const normalizedProfiles = normalizeProfiles(stored.profiles)
          const normalizedPeople = normalizePeople(stored.people)
          setTeam(normalizedPeople)
          setProfileData(normalizedProfiles)
          setSelected(normalizedPeople[0] ?? null)
          await talentData.save({ people: normalizedPeople, profiles: normalizedProfiles })
        } else {
          await talentData.save({ people: [], profiles: {} })
          if (!mounted) return
          setTeam([])
          setProfileData({})
          setSelected(null)
        }
        const storedActions = await talentData.listActions()
        if (mounted) setActionItems(storedActions)
      } catch (error) {
        if (!mounted) return
        setToast({
          message: error instanceof Error ? error.message : 'SQLite data could not be loaded.',
          tone: 'error',
        })
      }
    }
    void loadStoredData()
    return () => {
      mounted = false
    }
  }, [])

  const filtered = useMemo(() => team.filter(p =>
    `${p.name} ${p.role} ${p.level}`.toLowerCase().includes(query.toLowerCase())), [query, team])

  const notify = useCallback((message: string, tone: NoticeTone = 'success') => {
    setToast({ message, tone })
    window.setTimeout(() => setToast(null), 2600)
  }, [])

  const chooseFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) {
      setWorkbookFile(file)
      setFileName(file.name)
    }
  }

  const choosePhotos = (event: ChangeEvent<HTMLInputElement>) => {
    setPhotoFiles(Array.from(event.target.files ?? []))
  }

  const importWorkbook = async () => {
    if (!workbookFile) return
    try {
      const imported = await importTalentWorkbook(workbookFile, photoFiles)
      await talentData.save({ people: imported.people, profiles: imported.profiles })
      const importedActions = await talentData.replaceActionsFromSnapshot(imported)
      setTeam(imported.people)
      setProfileData(imported.profiles)
      setActionItems(importedActions)
      setSelected(null)
      setActive('overview')
      setImportOpen(false)
      notify(`Loaded ${imported.people.length} employees from ${workbookFile.name}`)
    } catch (error) {
      notify(error instanceof Error ? error.message : 'The workbook could not be imported.')
    }
  }

  const applyWorkIqEmployees = async (employees: WorkIqEmployee[]) => {
    if (!team.length) {
      if (!employees.length) throw new Error('WorkIQ returned no employees to create.')
      const today = new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit' })
      const nextTeam = employees.map((employee, index): Person => {
        const name = `${employee.firstName} ${employee.lastName}`
        return {
          id: index + 1,
          name,
          initials: `${employee.firstName[0]}${employee.lastName[0]}`.toUpperCase(),
          role: 'Role not available',
          level: employee.level ? normalizeWorkIqLevel(employee.level) : 'Level not available',
          tenureMonths: employee.tenureAtLevelMonths,
          positionStartDate: employee.tenureAtLevelMonths === null
            ? undefined
            : positionStartDateForMonths(employee.tenureAtLevelMonths),
          lastRewardPercent: null,
          discipline: 'Discipline not available',
          status: 'Not available',
          goals: '0 of 0',
          actions: 0,
          updated: today,
          accent: employeeAccents[index % employeeAccents.length],
        }
      })
      const nextProfiles = Object.fromEntries(nextTeam.map(person => [person.id, emptyProfile()]))
      const snapshot = { people: nextTeam, profiles: nextProfiles }
      await talentData.save(snapshot)
      const nextActions = await talentData.replaceActionsFromSnapshot(snapshot)
      setTeam(nextTeam)
      setProfileData(nextProfiles)
      setActionItems(nextActions)
      setSelected(nextTeam[0] ?? null)
      notify(`Created ${nextTeam.length} ${nextTeam.length === 1 ? 'employee' : 'employees'} from WorkIQ`)
      return nextTeam.length
    }

    const retrievedByName = new Map(employees.map(employee => [
      employeeNameKey(`${employee.firstName} ${employee.lastName}`),
      employee,
    ]))
    let matchedCount = 0
    const nextTeam = team.map(person => {
      const retrieved = retrievedByName.get(employeeNameKey(person.name))
      if (!retrieved || (retrieved.level === null && retrieved.tenureAtLevelMonths === null)) return person
      matchedCount += 1
      return {
        ...person,
        level: retrieved.level ? normalizeWorkIqLevel(retrieved.level) : person.level,
        tenureMonths: retrieved.tenureAtLevelMonths ?? person.tenureMonths,
        positionStartDate: retrieved.tenureAtLevelMonths === null
          ? person.positionStartDate
          : positionStartDateForMonths(retrieved.tenureAtLevelMonths),
      }
    })
    if (!matchedCount) throw new Error('No matched employee had a level or tenure-at-level value to update.')

    await talentData.save({ people: nextTeam, profiles: profileData })
    setTeam(nextTeam)
    setSelected(current => current
      ? nextTeam.find(person => person.id === current.id) ?? null
      : null)
    notify(`Updated ${matchedCount} ${matchedCount === 1 ? 'employee' : 'employees'} from WorkIQ`)
    return matchedCount
  }

  const backupDatabase = async () => {
    try {
      const backupPath = await talentData.backup()
      if (backupPath) notify('SQLite backup saved')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'The SQLite backup could not be created.')
    }
  }

  const exportWorkbook = async () => {
    try {
      await exportTalentWorkbook(team, profileData, actionItems)
      notify('Excel export created')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'The Excel export could not be created.')
    }
  }

  const deleteFeedback = async (employeeId: number, entryIds: string[]) => {
      const currentProfile = profileData[employeeId]
      const entries = currentProfile.feedbackEntries ?? []
      const deletedEntries = entries.filter(entry => entryIds.includes(entry.id))
      if (!deletedEntries.length) return

      let assessment = currentProfile.assessment
      deletedEntries.forEach(entry => {
        if (entry.score === null) return
        assessment = assessment.map(item => {
          if (item.dimension !== entry.category || item.evidence <= 0) return item
          const evidenceCount = item.evidence - 1
          const averageScore = evidenceCount === 0
            ? 0
            : Math.max(0, Math.min(5, ((item.current * item.evidence) - entry.score!) / evidenceCount))
          return {
            ...item,
            current: averageScore,
            evidence: evidenceCount,
            label: averageScore >= 4 ? 'Frequently exceeds' : averageScore >= 3 ? 'Meets' : 'Partially meets',
          }
        })
      })

      const removeDescriptions = (classification: EvidenceInput['classification'], items: string[]) => {
        const descriptions = deletedEntries
          .filter(entry => entry.classification === classification)
          .map(entry => entry.description)
        const remaining = [...items]
        descriptions.forEach(description => {
          const index = remaining.indexOf(description)
          if (index >= 0) remaining.splice(index, 1)
        })
        return remaining
      }

      const nextProfiles = {
        ...profileData,
        [employeeId]: {
          ...currentProfile,
          assessment,
          positive: removeDescriptions('positive', currentProfile.positive),
          improve: removeDescriptions('improve', currentProfile.improve),
          promotion: removeDescriptions('promotion', currentProfile.promotion),
          feedbackEntries: entries.filter(entry => !entryIds.includes(entry.id)),
        },
      }

      try {
        await talentData.save({ people: team, profiles: nextProfiles })
        setProfileData(nextProfiles)
        notify(`${deletedEntries.length} feedback ${deletedEntries.length === 1 ? 'item' : 'items'} deleted`)
      } catch (error) {
        notify(error instanceof Error ? error.message : 'Feedback could not be deleted from SQLite.')
      }
  }

  const updateFeedback = async (employeeId: number, entryId: string, description: string, score: number) => {
    const currentProfile = profileData[employeeId]
    const entries = currentProfile.feedbackEntries ?? []
    const existing = entries.find(entry => entry.id === entryId)
    if (!existing || existing.score === null) {
      throw new Error('Legacy or promotion feedback cannot be scored or updated.')
    }
    if (!description.trim()) throw new Error('Feedback text is required.')
    if (!Number.isFinite(score) || score < 0 || score > 5) {
      throw new Error('Feedback score must be a number from 0 to 5.0.')
    }

    const assessment = currentProfile.assessment.map(item => {
      if (item.dimension !== existing.category || item.evidence <= 0) return item
      const averageScore = Math.max(0, Math.min(5,
        ((item.current * item.evidence) - existing.score! + score) / item.evidence))
      return {
        ...item,
        current: averageScore,
        label: averageScore >= 4 ? 'Frequently exceeds' : averageScore >= 3 ? 'Meets' : 'Partially meets',
      }
    })
    const replaceDescription = (items: string[]) => {
      const updated = [...items]
      const index = updated.indexOf(existing.description)
      if (index >= 0) updated[index] = description.trim()
      return updated
    }
    const nextProfiles = {
      ...profileData,
      [employeeId]: {
        ...currentProfile,
        assessment,
        [existing.classification]: replaceDescription(currentProfile[existing.classification]),
        feedbackEntries: entries.map(entry => entry.id === entryId
          ? { ...entry, description: description.trim(), score }
          : entry),
      },
    }

    await talentData.save({ people: team, profiles: nextProfiles })
    setProfileData(nextProfiles)
    notify('Feedback updated in SQLite')
  }

  const saveAction = async (action: ActionInput) => {
    const saved = await talentData.saveAction(action)
    setActionItems(current => {
      const exists = current.some(item => item.id === saved.id)
      return exists
        ? current.map(item => item.id === saved.id ? saved : item)
        : [...current, saved]
    })
  }

  const saveTenure = async (employeeId: number, months: number) => {
    const nextTeam = team.map(person => person.id === employeeId
      ? {
          ...person,
          tenureMonths: months,
          positionStartDate: positionStartDateForMonths(months),
        }
      : person)
    await talentData.save({ people: nextTeam, profiles: profileData })
    setTeam(nextTeam)
    setSelected(nextTeam.find(person => person.id === employeeId) ?? null)
    setTenureOpen(false)
    notify('Months in position updated')
  }

  const openActionCount = actionItems.filter(item => item.status !== 'completed').length

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="icon-button mobile-menu" onClick={() => setMobileNav(!mobileNav)} aria-label="Toggle navigation"><Menu /></button>
        <div className="brand-mark"><span>TC</span></div>
        <div className="brand">Talent Compass <span>Manager workspace</span></div>
        <div className="top-actions">
          <span className="confidential"><ShieldCheck size={15} /> Offline · local SQLite storage</span>
          <div className="mini-avatar">OW</div>
        </div>
      </header>

      <aside className={`sidebar ${mobileNav ? 'open' : ''}`}>
        <div className="nav-group">
          <p>WORKSPACE</p>
          {nav.map(item => <button key={item.id} className={active === item.id ? 'active' : ''} onClick={() => {
            setActive(item.id); setSelected(null); setMobileNav(false)
            if (item.id === 'import') setImportOpen(true)
          }}><item.icon size={18} />{item.label}{item.id === 'actions' && <b>{openActionCount}</b>}</button>)}
        </div>
        <div className="nav-group team-nav">
          <p>MY TEAM <span>{team.length}</span></p>
          {team.slice(0, 4).map(person => <button key={person.id} onClick={() => { setSelected(person); setActive('person'); setMobileNav(false) }} className={selected?.id === person.id && active === 'person' ? 'active' : ''}>
            <Avatar person={person} /> <span>{person.name}<small>{formatLevel(person.level)}</small></span>
          </button>)}
          <button className="view-all" onClick={() => { setActive('overview'); setSelected(null) }}>View all team members <ChevronRight size={15} /></button>
        </div>
        <div className="sidebar-bottom">
          <button className="backup-data" onClick={exportWorkbook}><Upload size={17} /><span>Export to Excel<small>Migration copy</small></span></button>
          <button className="backup-data" onClick={backupDatabase}><FileText size={17} /><span>Back up data<small>Copy SQLite database</small></span></button>
        </div>
      </aside>

      <main>
        {active === 'person' && selected ? (
          <EmployeeDetail person={selected} profile={profileData[selected.id]} openEvidence={() => setEvidenceOpen(true)} openTenure={() => setTenureOpen(true)} openCategory={setCategoryOpen} deleteFeedback={entryIds => deleteFeedback(selected.id, entryIds)} notify={notify} />
        ) : active === 'actions' ? (
          <ActionsPage people={team} actions={actionItems} onSave={saveAction} notify={notify} />
        ) : (
          <Overview filtered={filtered} teamCount={team.length} actions={actionItems} query={query} setQuery={setQuery} selectPerson={(p) => { setSelected(p); setActive('person') }} openImport={() => setImportOpen(true)} />
        )}
      </main>

      {importOpen && <ImportModal
        close={() => setImportOpen(false)}
        people={team}
        fileName={fileName}
        photoCount={photoFiles.length}
        chooseFile={chooseFile}
        choosePhotos={choosePhotos}
        importWorkbook={importWorkbook}
        applyWorkIqEmployees={applyWorkIqEmployees}
      />}
      {evidenceOpen && selected && <EvidenceDrawer close={() => setEvidenceOpen(false)} onSave={async evidence => {
        try {
          const currentProfile = profileData[selected.id]
          const items = currentProfile[evidence.classification]
          const assessment = evidence.score === null ? currentProfile.assessment : currentProfile.assessment.map(item => {
            if (item.dimension !== evidence.category) return item
            const evidenceCount = item.evidence + 1
            const averageScore = ((item.current * item.evidence) + evidence.score!) / evidenceCount
            return {
              ...item,
              current: averageScore,
              evidence: evidenceCount,
              label: averageScore >= 4 ? 'Frequently exceeds' : averageScore >= 3 ? 'Meets' : 'Partially meets',
            }
          })
          const nextProfiles = {
            ...profileData,
            [selected.id]: {
              ...currentProfile,
              assessment,
              [evidence.classification]: [evidence.description, ...items],
              feedbackEntries: [{
                id: crypto.randomUUID(),
                classification: evidence.classification,
                category: evidence.category,
                description: evidence.description,
                score: evidence.score,
                date: evidence.date,
              }, ...(currentProfile.feedbackEntries ?? [])],
            },
          }
          await talentData.save({ people: team, profiles: nextProfiles })
          setProfileData(nextProfiles)
          notify('Evidence saved to SQLite')
          setEvidenceOpen(false)
        } catch (error) {
          notify(error instanceof Error ? error.message : 'Evidence could not be saved to SQLite.')
        }
      }} />}
      {tenureOpen && selected && <TenureDrawer
        person={selected}
        close={() => setTenureOpen(false)}
        onSave={months => saveTenure(selected.id, months)}
      />}
      {categoryOpen && selected && <CategoryFeedbackDrawer
        category={categoryOpen}
        profile={profileData[selected.id]}
        close={() => setCategoryOpen(null)}
        onDelete={entryId => deleteFeedback(selected.id, [entryId])}
        onUpdate={(entryId, description, score) => updateFeedback(selected.id, entryId, description, score)}
      />}
      {toast && <div className={`toast ${toast.tone}`} role={toast.tone === 'error' ? 'alert' : 'status'}>
        {toast.tone === 'error' ? <CircleAlert size={18} /> : <Check size={18} />}{toast.message}
      </div>}
    </div>
  )
}

function Overview({ filtered, teamCount, actions, query, setQuery, selectPerson, openImport }: {
  filtered: Person[]; teamCount: number; actions: ActionItem[]; query: string; setQuery: (s: string) => void; selectPerson: (p: Person) => void; openImport: () => void
}) {
  const openActions = actions.filter(item => item.status !== 'completed')
  const attentionPerson = filtered.find(person => goalsNeedReview(person.goals))
  const goalsNeedingReview = filtered.filter(person => goalsNeedReview(person.goals)).length
  return <div className="page">
    <div className="page-heading">
      <div><p className="eyebrow">WEDNESDAY, AUGUST 19</p><h1>Good morning, Oz</h1><p>Here is where your team needs attention this week.</p></div>
      <button className="primary" onClick={openImport}><Upload size={17} /> Import data</button>
    </div>
    <section className="metrics">
      <article><div className="metric-icon purple"><Users /></div><div><span>Team members</span><strong>{teamCount}</strong><small>Loaded from workbook</small></div></article>
      <article><div className="metric-icon blue"><Target /></div><div><span>Goals needing review</span><strong>{goalsNeedingReview}</strong><small>Tracked on profiles</small></div></article>
      <article><div className="metric-icon green"><Flag /></div><div><span>Open commitments</span><strong>{openActions.length}</strong><small>Tracked in Actions</small></div></article>
    </section>
    {attentionPerson && <section className="panel attention">
      <div className="section-title"><div><span className="pulse" />Needs your attention</div><button>View all <ChevronRight size={15} /></button></div>
      <div className="attention-grid">
        <div className="attention-item"><div className="alert-icon"><CircleAlert /></div><div><h3>Goal needs review</h3><p>{attentionPerson.name} · {attentionPerson.goals} milestones completed</p></div><button onClick={() => selectPerson(attentionPerson)}>Review profile</button></div>
      </div>
    </section>}
    <section className="panel team-panel">
      <div className="section-title">
        <div>My team <span className="count">{teamCount} people</span></div>
        <div className="table-tools"><label><Search size={16} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search team" /></label><button className="secondary">Filter <ChevronDown size={14} /></button></div>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Employee</th><th>Level</th><th>Goal progress</th><th>Open actions</th><th>Last updated</th><th /></tr></thead>
          <tbody>{filtered.map(person => <tr key={person.id} onClick={() => selectPerson(person)}>
            <td><div className="person-cell"><Avatar person={person} /><div><strong>{person.name}</strong><span>{person.role}</span></div></div></td>
            <td><span className="level">{formatLevel(person.level)}</span></td>
            <td><div className="progress-cell"><span>{person.goals}</span><i><b style={{ width: `${goalCompletion(person.goals)}%` }} /></i></div></td>
            <td>{openActions.filter(item => item.employeeId === person.id).length || <span className="muted">—</span>}</td><td>{person.updated}</td><td><MoreHorizontal size={17} /></td>
          </tr>)}</tbody>
        </table>
      </div>
    </section>
    <div className="privacy-note"><ShieldCheck size={16} /><span><b>Manager confidential.</b> Talent assessments are visible only to you and authorized leaders. Avoid exporting sensitive promotion information.</span><button>Learn more</button></div>
  </div>
}

function EmployeeDetail({ person, profile, openEvidence, openTenure, openCategory, deleteFeedback, notify }: {
  person: Person
  profile: Profile
  openEvidence: () => void
  openTenure: () => void
  openCategory: (category: string) => void
  deleteFeedback: (entryIds: string[]) => Promise<void>
  notify: Notify
}) {
  const evidenceTotal = profile.assessment.reduce((sum, item) => sum + item.evidence, 0)
  const sufficientDimensions = profile.assessment.filter(item => item.evidence >= 3).length
  const levelMatch = person.level.match(/\d+/)?.[0]
  const currentLevel = levelMatch ? Number(levelMatch) : null
  const nextLevel = currentLevel === null ? null : currentLevel + 1
  const currentLevelExpectation = currentLevel === null
    ? 'Current-level expectations are unavailable until an employee level and discipline are provided.'
    : expectationForLevel(currentLevel, person.discipline)
  const nextLevelExpectation = nextLevel === null
    ? 'Next-level expectations are unavailable until an employee level and discipline are provided.'
    : expectationForLevel(nextLevel, person.discipline)
  const [exportingPdf, setExportingPdf] = useState(false)
  const downloadPdf = async () => {
    const collapsedDetails = Array.from(
      document.querySelectorAll<HTMLDetailsElement>('.employee-page .expectations details:not([open])'),
    )
    try {
      setExportingPdf(true)
      collapsedDetails.forEach(detail => {
        detail.open = true
      })
      await document.fonts.ready
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
      const savedPath = await talentData.exportEmployeePdf(person.name)
      if (savedPath) notify('Offline PDF snapshot saved')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'The PDF snapshot could not be created.', 'error')
    } finally {
      collapsedDetails.forEach(detail => {
        detail.open = false
      })
      setExportingPdf(false)
    }
  }
  const downloadProfile = () => {
    const bullets = (items: string[]) => items.map(item => `- ${item}`).join('\n')
    const assessmentRows = profile.assessment
      .map(item => `| ${item.dimension} | ${item.current.toFixed(1)} |`)
      .join('\n')
    const markdown = [
      `# ${person.name}`,
      '',
      `- **Role:** ${person.role}`,
      `- **Discipline:** ${person.discipline}`,
      `- **Level:** ${person.level}`,
      `- **Time in current position:** ${tenureMonthsFor(person) === null ? 'Not available' : `${tenureMonthsFor(person)} months`}`,
      `- **Last Reward:** ${person.lastRewardPercent === null ? 'Not available' : `${person.lastRewardPercent}%`}`,
      `- **Last updated:** ${person.updated}, 2026`,
      '',
      '## Category evaluation',
      '',
      '| Category | Current score |',
      '| --- | ---: |',
      assessmentRows,
      '',
      '## Positive impact',
      '',
      bullets(profile.positive),
      '',
      '## Areas for improvement',
      '',
      bullets(profile.improve),
      '',
      '## Promotion case',
      '',
      `**Readiness:** ${profile.readiness}`,
      '',
      bullets(profile.promotion),
      '',
      '## Current role expectations',
      '',
      `**${person.level}:** ${currentLevelExpectation}`,
      '',
      '## Next-level role expectations',
      '',
      `**${nextLevel === null ? 'Next level unavailable' : `Level ${nextLevel}`}:** ${nextLevelExpectation}`,
      '',
    ].join('\n')
    const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${person.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}-talent-profile.md`
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  return <div className="page employee-page">
    <div className="breadcrumb"><Home size={14} /> My team <ChevronRight size={13} /> <span>{person.name}</span></div>
    <section className="employee-header">
      <Avatar person={person} large />
      <div className="employee-name"><div><h1>{person.name}</h1><span className="level">{formatLevel(person.level)}</span><button className="employee-fact tenure-edit" type="button" onClick={openTenure} title="Edit time in current position"><b>Time in position</b>{tenureMonthsFor(person) === null ? 'Not available' : `${tenureMonthsFor(person)} months`}<Pencil size={11} /></button><span className="employee-fact reward"><b>Last Reward</b>{person.lastRewardPercent === null ? 'Not available' : `${person.lastRewardPercent}%`}</span></div><p>{person.role} · {person.discipline}</p><small>Last updated {person.updated}, 2026</small></div>
      <div className="employee-actions"><span className="confidential"><ShieldCheck size={14} /> Manager confidential</span><button className="secondary pdf-download" type="button" disabled={exportingPdf} onClick={() => void downloadPdf()}><Download size={16} /> {exportingPdf ? 'Creating PDF…' : 'Download PDF'}</button><button className="primary" onClick={openEvidence}><Plus size={17} /> Add evidence</button></div>
    </section>
    <section className="panel assessment-panel">
      <div className="section-title assessment-title">
        <div><h2>Level-relative assessment</h2><p>Evidence against {person.discipline} career-stage expectations · assessed {person.updated}</p></div>
        <button className="download-profile" type="button" onClick={downloadProfile} title="Download employee profile as Markdown" aria-label={`Download ${person.name} profile as Markdown`}><FileText size={22} /></button>
      </div>
      <div className="assessment-content">
        <div className="chart-side">
          <div className="chart-legend"><span><i className="current-dot" /> Current evidence</span></div>
          <div className="radar-wrap" aria-label="Level-relative assessment radar chart">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={profile.assessment} margin={{ top: 20, right: 55, bottom: 15, left: 55 }}>
                <PolarGrid stroke="#d9dce6" />
                <PolarAngleAxis dataKey="dimension" tick={{ fill: '#4a4e5b', fontSize: 12 }} />
                <PolarRadiusAxis angle={90} domain={[0, 5]} tick={false} axisLine={false} />
                <Radar dataKey="current" stroke="#6b5bd2" fill="#7564d8" fillOpacity={0.25} strokeWidth={2.5} dot={{ r: 4, fill: '#6757c8' }} />
                <Tooltip formatter={(value) => [`${value} / 5`, 'Evidence score']} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
          <div className="scale"><span>1 · Does not yet meet</span><span>3 · Meets</span><span>5 · Sustained next-level</span></div>
        </div>
        <div className="expectations">
          <div className="expectation-head"><div><span>CURRENT ROLE EXPECTATIONS</span><h3>{person.role} · {formatLevel(person.level)}</h3></div></div>
          <div className="coverage"><div><span>Evidence coverage</span><strong>{evidenceTotal} items</strong></div><i><b style={{ width: `${sufficientDimensions / profile.assessment.length * 100}%` }} /></i><small>Sufficient evidence in {sufficientDimensions} of {profile.assessment.length} dimensions</small></div>
          <div className="level-expectation-grid">
            <article className="level-expectation-card current">
              <div><span>Current level</span><strong>{currentLevel === null ? 'N/A' : `L${currentLevel}`}</strong></div>
              <p>{currentLevelExpectation}</p>
            </article>
            <article className="level-expectation-card next">
              <div><span>Next level</span><strong>{nextLevel === null ? 'N/A' : `L${nextLevel}`}</strong></div>
              <p>{nextLevelExpectation}</p>
            </article>
          </div>
          <small className="expectation-source">Source: PMs By Level · Product Management only</small>
        </div>
      </div>
      <div className="assessment-table">
        {profile.assessment.map(a => <button key={a.dimension} onClick={() => openCategory(a.dimension)} aria-label={`View ${a.dimension} feedback`}><span>{a.dimension}</span><b>{a.current.toFixed(1)}</b><em>{a.label}</em><small>{a.evidence} evidence items</small><ChevronRight size={15} /></button>)}
      </div>
    </section>
    <section className="summary-grid profile-summaries">
      <SummaryCard title="Positive impact" icon={<TrendingUp />} tone="positive" classification="positive" items={profile.positive} entries={profile.feedbackEntries ?? []} onDelete={deleteFeedback} />
      <SummaryCard title="Areas for improvement" icon={<Target />} tone="improve" classification="improve" items={profile.improve} entries={profile.feedbackEntries ?? []} onDelete={deleteFeedback} />
    </section>
    <section className="promotion-grid">
      <SummaryCard title="Promotion case" icon={<Sparkles />} tone="promotion" classification="promotion" items={profile.promotion} entries={profile.feedbackEntries ?? []} badge={profile.readiness} onDelete={deleteFeedback} />
      <PromotionSupport employeeId={person.id} notify={notify} />
    </section>
  </div>
}

function formatFileSize(sizeBytes: number) {
  if (sizeBytes < 1024 * 1024) return `${Math.max(1, Math.round(sizeBytes / 1024))} KB`
  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`
}

function PromotionSupport({ employeeId, notify }: { employeeId: number; notify: Notify }) {
  const [documents, setDocuments] = useState<RecommendationDocument[]>([])
  const [recommenders, setRecommenders] = useState<Recommender[]>([])
  const [editing, setEditing] = useState<Recommender | null>(null)
  const [adding, setAdding] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [busyAction, setBusyAction] = useState('')

  useEffect(() => {
    let mounted = true
    setLoading(true)
    setLoadError('')
    Promise.all([
      talentData.listRecommendationDocuments(employeeId),
      talentData.listRecommenders(employeeId),
    ]).then(([nextDocuments, nextRecommenders]) => {
      if (!mounted) return
      setDocuments(nextDocuments)
      setRecommenders(nextRecommenders)
      setLoading(false)
    }).catch(error => {
      if (!mounted) return
      const message = error instanceof Error ? error.message : 'Promotion support details could not be loaded.'
      setLoadError(message)
      setLoading(false)
      notify(message, 'error')
    })
    return () => {
      mounted = false
    }
  }, [employeeId, notify, reloadKey])

  const addDocument = async () => {
    setBusyAction('add-document')
    try {
      const document = await talentData.addRecommendationDocument(employeeId)
      if (!document) return
      setDocuments(current => [document, ...current])
      notify('Recommendation document added')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Recommendation document could not be added.', 'error')
    } finally {
      setBusyAction('')
    }
  }

  const deleteDocument = async (document: RecommendationDocument) => {
    if (!window.confirm(`Delete "${document.fileName}"? This cannot be undone.`)) return
    setBusyAction(`delete-document-${document.id}`)
    try {
      await talentData.deleteRecommendationDocument(document.id)
      setDocuments(current => current.filter(item => item.id !== document.id))
      notify('Recommendation document deleted')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Recommendation document could not be deleted.', 'error')
    } finally {
      setBusyAction('')
    }
  }

  const openDocument = async (documentId: string) => {
    setBusyAction(`open-document-${documentId}`)
    try {
      await talentData.openRecommendationDocument(documentId)
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Recommendation document could not be opened.', 'error')
    } finally {
      setBusyAction('')
    }
  }

  const saveRecommender = async (input: RecommenderInput) => {
    setBusyAction(input.id ? `save-recommender-${input.id}` : 'add-recommender')
    try {
      const saved = await talentData.saveRecommender(input)
      setRecommenders(current => current.some(item => item.id === saved.id)
        ? current.map(item => item.id === saved.id ? saved : item)
        : [...current, saved])
      setEditing(null)
      setAdding(false)
      notify(input.id ? 'Recommender updated' : 'Recommender added')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Recommender could not be saved.', 'error')
      throw error
    } finally {
      setBusyAction('')
    }
  }

  const deleteRecommender = async (recommender: Recommender) => {
    if (!window.confirm(`Delete recommender "${recommender.fullName}"? This cannot be undone.`)) return
    setBusyAction(`delete-recommender-${recommender.id}`)
    try {
      await talentData.deleteRecommender(recommender.id)
      setRecommenders(current => current.filter(item => item.id !== recommender.id))
      notify('Recommender deleted')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Recommender could not be deleted.', 'error')
    } finally {
      setBusyAction('')
    }
  }

  return <article className="promotion-support" aria-busy={loading || !!busyAction}>
    <section>
      <div className="promotion-support-head"><div><Users size={15} /><h3>Recommenders</h3></div><button type="button" disabled={loading || !!busyAction} onClick={() => { setEditing(null); setAdding(true) }}><Plus size={13} /> Add</button></div>
      <div className="promotion-support-list">
        {loading && <p className="promotion-empty">Loading recommenders...</p>}
        {loadError && <p className="promotion-error">{loadError}<button type="button" onClick={() => setReloadKey(key => key + 1)}>Retry</button></p>}
        {!loading && !loadError && !recommenders.length && !adding && <p className="promotion-empty">No recommenders added yet.</p>}
        {recommenders.map(recommender => editing?.id === recommender.id
          ? <RecommenderForm key={recommender.id} employeeId={employeeId} recommender={recommender} cancel={() => setEditing(null)} save={saveRecommender} />
          : <div className="recommender-row" key={recommender.id}><div><strong>{recommender.fullName}</strong><small>{recommender.title}</small></div><span><button type="button" disabled={!!busyAction} onClick={() => { setAdding(false); setEditing(recommender) }} aria-label={`Edit ${recommender.fullName}`}><Pencil size={12} /></button><button type="button" disabled={!!busyAction} onClick={() => void deleteRecommender(recommender)} aria-label={`Delete ${recommender.fullName}`}><Trash2 size={12} /></button></span></div>)}
        {adding && <RecommenderForm employeeId={employeeId} recommender={null} cancel={() => setAdding(false)} save={saveRecommender} />}
      </div>
    </section>
    <section>
      <div className="promotion-support-head"><div><FileText size={15} /><h3>Recommendation documents</h3></div><button type="button" disabled={loading || !!busyAction} onClick={() => void addDocument()}><Upload size={13} /> Upload</button></div>
      <div className="promotion-support-list">
        {loading && <p className="promotion-empty">Loading documents...</p>}
        {!loading && !loadError && !documents.length && <p className="promotion-empty">Upload PDF or Word recommendation documents, up to 20 MB each.</p>}
        {documents.map(document => <div className="document-row" key={document.id}><button type="button" disabled={!!busyAction} className="document-open" onClick={() => void openDocument(document.id)}><FileText size={15} /><span><strong>{document.fileName}</strong><small>{formatFileSize(document.sizeBytes)}</small></span></button><button type="button" disabled={!!busyAction} className="document-delete" onClick={() => void deleteDocument(document)} aria-label={`Delete ${document.fileName}`}><Trash2 size={12} /></button></div>)}
      </div>
    </section>
  </article>
}

function RecommenderForm({ employeeId, recommender, cancel, save }: {
  employeeId: number
  recommender: Recommender | null
  cancel: () => void
  save: (input: RecommenderInput) => Promise<void>
}) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  return <form className="recommender-form" onSubmit={event => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setSaving(true)
    setError('')
    void save({
      id: recommender?.id,
      employeeId,
      fullName: String(data.get('fullName')).trim(),
      title: String(data.get('title')).trim(),
    }).catch(saveError => {
      setError(saveError instanceof Error ? saveError.message : 'Recommender could not be saved.')
      setSaving(false)
    })
  }}>
    <label>Full name<input name="fullName" defaultValue={recommender?.fullName ?? ''} required /></label>
    <label>Job title<input name="title" defaultValue={recommender?.title ?? ''} required /></label>
    {error && <small className="recommender-error">{error}</small>}
    <div><button type="button" disabled={saving} onClick={cancel}>Cancel</button><button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button></div>
  </form>
}

function TenureDrawer({ person, close, onSave }: {
  person: Person
  close: () => void
  onSave: (months: number) => Promise<void>
}) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const currentMonths = tenureMonthsFor(person)
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [close])
  return <div className="drawer-backdrop" onMouseDown={close}><aside className="drawer tenure-drawer" role="dialog" aria-modal="true" aria-labelledby="tenure-drawer-title" onMouseDown={event => event.stopPropagation()}>
    <div className="modal-head"><div><span className="modal-icon"><Pencil /></span><div><h2 id="tenure-drawer-title">Edit time in current position</h2><p>Set the current value once; it will increase automatically each month.</p></div></div><button className="icon-button" onClick={close} aria-label="Close time in current position editor"><X /></button></div>
    <form onSubmit={event => {
      event.preventDefault()
      const months = Number(new FormData(event.currentTarget).get('months'))
      if (!Number.isInteger(months) || months < 0) {
        setError('Enter a non-negative whole number of months.')
        return
      }
      setSaving(true)
      setError('')
      void onSave(months).catch(saveError => {
        setError(saveError instanceof Error ? saveError.message : 'Months in position could not be saved.')
        setSaving(false)
      })
    }}>
      <label>Months in current position<input autoFocus name="months" type="number" min="0" step="1" defaultValue={currentMonths ?? ''} placeholder="For example, 18" required /></label>
      <div className="sensitivity-hint"><ShieldCheck /><span>The app stores the calculated position start date and derives the month count from it going forward.</span></div>
      {error && <div className="drawer-error"><CircleAlert size={15} />{error}</div>}
      <div className="modal-actions"><button type="button" className="secondary" onClick={close}>Cancel</button><button className="primary" disabled={saving}>{saving ? 'Saving…' : 'Save months'}</button></div>
    </form>
  </aside></div>
}

function SummaryCard({ title, icon, tone, classification, items, entries, badge, onDelete }: {
  title: string
  icon: React.ReactNode
  tone: string
  classification: FeedbackEntry['classification']
  items: string[]
  entries: FeedbackEntry[]
  badge?: string
  onDelete: (entryIds: string[]) => Promise<void>
}) {
  const listRef = useRef<HTMLUListElement>(null)
  const [visibleHeight, setVisibleHeight] = useState<number>()
  const [editing, setEditing] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const editableEntries = entries.filter(entry => entry.classification === classification)
  const editableItems = editableEntries.map(entry => ({ description: entry.description, entry }))
  const legacyItems = [...items]
  editableEntries.forEach(entry => {
    const index = legacyItems.indexOf(entry.description)
    if (index >= 0) legacyItems.splice(index, 1)
  })
  const displayedItems = [
    ...editableItems,
    ...legacyItems.map(description => ({ description, entry: null })),
  ]

  useLayoutEffect(() => {
    const list = listRef.current
    if (!list || items.length <= 10) {
      setVisibleHeight(undefined)
      return
    }

    const eleventhItem = list.children[10] as HTMLElement
    const updateHeight = () => {
      const height = eleventhItem.getBoundingClientRect().top - list.getBoundingClientRect().top
      setVisibleHeight(Math.max(1, Math.round(height)))
    }
    const observer = new ResizeObserver(updateHeight)
    Array.from(list.children).slice(0, 11).forEach(item => observer.observe(item))
    updateHeight()
    return () => observer.disconnect()
  }, [displayedItems.length, items.length])

  const toggleEditing = () => {
    setEditing(current => !current)
    setSelectedIds([])
  }

  const deleteSelected = async () => {
    if (!selectedIds.length) return
    await onDelete(selectedIds)
    setSelectedIds([])
    setEditing(false)
  }

  return <article className={`summary-card ${tone}`}><div className="summary-head"><span>{icon}</span><h3>{title}</h3>{badge && <em>{badge}</em>}<button className={`edit-feedback ${editing ? 'active' : ''}`} type="button" onClick={toggleEditing} title={editing ? 'Finish editing' : `Edit ${title}`} aria-label={editing ? `Finish editing ${title}` : `Edit ${title}`}><Pencil size={14} /></button></div>
    <ul ref={listRef} className={displayedItems.length > 10 ? 'scrollable' : ''} style={visibleHeight ? { height: visibleHeight } : undefined}>{displayedItems.map(({ description, entry }, index) => <li className={editing ? 'editing' : ''} key={entry?.id ?? `legacy-${description}-${index}`}>
      {editing && <input type="checkbox" disabled={!entry} checked={entry ? selectedIds.includes(entry.id) : false} title={entry ? 'Select feedback for deletion' : 'Legacy feedback cannot be deleted because its original score was not stored.'} onChange={() => entry && setSelectedIds(current => current.includes(entry.id) ? current.filter(id => id !== entry.id) : [...current, entry.id])} />}
      <span>{description}</span>
      {editing && !entry && <small>Legacy item</small>}
    </li>)}</ul>
    {editing && <div className="feedback-edit-actions"><small>{selectedIds.length ? `${selectedIds.length} selected` : 'Select feedback to delete'}</small><button type="button" disabled={!selectedIds.length} onClick={() => void deleteSelected()}><Trash2 size={13} /> Delete</button></div>}
  </article>
}

function ActionsPage({ people, actions, onSave, notify }: {
  people: Person[]
  actions: ActionItem[]
  onSave: (action: ActionInput) => Promise<void>
  notify: Notify
}) {
  const [selectedEmployees, setSelectedEmployees] = useState<number[]>([])
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [editingAction, setEditingAction] = useState<ActionItem | null>(null)
  const visibleActions = useMemo(() => actions
    .filter(action => !selectedEmployees.length || selectedEmployees.includes(action.employeeId))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.enteredAt.localeCompare(b.enteredAt)), [actions, selectedEmployees])
  const peopleById = useMemo(() =>
    new Map(people.map(person => [person.id, person])), [people])
  const filterLabel = selectedEmployees.length === 0
    ? 'All employees'
    : selectedEmployees.length === 1
      ? peopleById.get(selectedEmployees[0])?.name ?? '1 employee'
      : `${selectedEmployees.length} employees`

  const toggleEmployee = (employeeId: number) => {
    setSelectedEmployees(current => current.includes(employeeId)
      ? current.filter(id => id !== employeeId)
      : [...current, employeeId])
  }

  const openNewAction = () => {
    setEditingAction(null)
    setDrawerOpen(true)
  }

  const openEditAction = (action: ActionItem) => {
    setEditingAction(action)
    setDrawerOpen(true)
  }

  const save = async (action: ActionInput) => {
    await onSave(action)
    notify(action.id ? 'Action updated in SQLite' : 'Action added to SQLite')
    setDrawerOpen(false)
    setEditingAction(null)
  }

  return <div className="page">
    <div className="page-heading"><div><p className="eyebrow">FOLLOW-THROUGH</p><h1>Actions & commitments</h1><p>Keep employee actions and manager promises visible in one place.</p></div><button className="primary" onClick={openNewAction}><Plus size={17} /> Add action</button></div>
    <section className="panel actions-list">
      <div className="section-title action-list-head">
        <div>Action list <span className="count">{visibleActions.length} {visibleActions.length === 1 ? 'item' : 'items'}</span></div>
        <details className="action-filter">
          <summary className="secondary">{filterLabel}<ChevronDown size={14} /></summary>
          <div className="action-filter-menu">
            <button type="button" className={!selectedEmployees.length ? 'active' : ''} onClick={() => setSelectedEmployees([])}>
              <span className="filter-check">{!selectedEmployees.length && <Check size={12} />}</span>All employees
            </button>
            {people.map(person => <label key={person.id}>
              <input type="checkbox" checked={selectedEmployees.includes(person.id)} onChange={() => toggleEmployee(person.id)} />
              <span className="filter-check">{selectedEmployees.includes(person.id) && <Check size={12} />}</span><Avatar person={person} /><span>{person.name}<small>{person.level}</small></span>
            </label>)}
          </div>
        </details>
      </div>
      <div className="table-wrap">
        <table className="action-table">
          <thead><tr><th>Due date</th><th>Description</th><th>Employee</th><th>Entered by</th><th>Entered date</th><th>Status</th><th /></tr></thead>
          <tbody>
            {visibleActions.map(action => {
              const person = peopleById.get(action.employeeId)
              return <tr key={action.id} onClick={() => openEditAction(action)}>
                <td><strong className="action-due">{formatActionDate(action.dueDate)}</strong></td>
                <td className="action-description">{action.description}</td>
                <td>{person ? <div className="action-person"><Avatar person={person} /><span>{person.name}</span></div> : 'Unknown employee'}</td>
                <td>{action.enteredBy === 'manager' ? 'Manager' : 'Employee'}</td>
                <td>{formatActionDate(action.enteredAt)}</td>
                <td><span className={`action-status ${action.status}`}>{actionStatusLabels[action.status]}</span></td>
                <td><button className="edit-action" type="button" onClick={event => { event.stopPropagation(); openEditAction(action) }} aria-label={`Edit ${action.description}`}><Pencil size={14} /></button></td>
              </tr>
            })}
          </tbody>
        </table>
        {!visibleActions.length && <div className="empty-actions">No actions match the selected employees.</div>}
      </div>
    </section>
    {drawerOpen && <ActionDrawer
      key={editingAction?.id ?? 'new-action'}
      people={people}
      action={editingAction}
      close={() => { setDrawerOpen(false); setEditingAction(null) }}
      onSave={save}
    />}
  </div>
}

function ActionDrawer({ people, action, close, onSave }: {
  people: Person[]
  action: ActionItem | null
  close: () => void
  onSave: (action: ActionInput) => Promise<void>
}) {
  const defaultDueDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setSaving(true)
    setError('')
    try {
      await onSave({
        id: action?.id,
        employeeId: Number(data.get('employeeId')),
        description: String(data.get('description')).trim(),
        dueDate: String(data.get('dueDate')),
        status: String(data.get('status')) as ActionItem['status'],
        enteredBy: String(data.get('enteredBy')) as ActionItem['enteredBy'],
      })
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'The action could not be saved.')
      setSaving(false)
    }
  }

  return <div className="drawer-backdrop" onMouseDown={close}>
    <aside className="drawer action-drawer" onMouseDown={event => event.stopPropagation()}>
      <div className="modal-head"><div><span className="modal-icon"><ClipboardCheck /></span><div><h2>{action ? 'Edit action' : 'Add action'}</h2><p>{action ? 'Update the action details and ownership.' : 'Create a follow-through item for a team member.'}</p></div></div><button className="icon-button" onClick={close}><X /></button></div>
      <form onSubmit={event => void submit(event)}>
        <label>Employee<select name="employeeId" defaultValue={action?.employeeId ?? people[0]?.id} required>{people.map(person => <option key={person.id} value={person.id}>{person.name} · {person.level}</option>)}</select></label>
        <label>Action description<textarea name="description" defaultValue={action?.description ?? ''} placeholder="Describe the action or commitment…" required /></label>
        <div className="form-row">
          <label>Due date<input name="dueDate" type="date" defaultValue={action?.dueDate ?? defaultDueDate} required /></label>
          <label>Status<select name="status" defaultValue={action?.status ?? 'open'}><option value="open">Open</option><option value="in_progress">In progress</option><option value="completed">Completed</option></select></label>
        </div>
        <label>Entered by<select name="enteredBy" defaultValue={action?.enteredBy ?? 'manager'}><option value="manager">Manager</option><option value="employee">Employee</option></select></label>
        <label>Entered date<input value={action ? formatActionDate(action.enteredAt) : 'Set automatically when saved'} disabled /></label>
        {error && <div className="drawer-error"><CircleAlert size={15} />{error}</div>}
        <div className="sensitivity-hint"><ShieldCheck /><span><b>Manager workspace.</b> This action is linked to the selected employee and stored in the local SQLite database.</span></div>
        <div className="modal-actions"><button type="button" className="secondary" onClick={close}>Cancel</button><button className="primary" disabled={saving}>{saving ? 'Saving…' : action ? 'Save changes' : 'Add action'}</button></div>
      </form>
    </aside>
  </div>
}

function ImportModal({ close, people, fileName, photoCount, chooseFile, choosePhotos, importWorkbook, applyWorkIqEmployees }: {
  close: () => void
  people: Person[]
  fileName: string
  photoCount: number
  chooseFile: (e: ChangeEvent<HTMLInputElement>) => void
  choosePhotos: (e: ChangeEvent<HTMLInputElement>) => void
  importWorkbook: () => Promise<void>
  applyWorkIqEmployees: (employees: WorkIqEmployee[]) => Promise<number>
}) {
  const [source, setSource] = useState<'excel' | 'workiq'>('excel')
  const [workIqEmployees, setWorkIqEmployees] = useState<WorkIqEmployee[]>([])
  const [retrieving, setRetrieving] = useState(false)
  const [applying, setApplying] = useState(false)
  const [error, setError] = useState('')
  const isFirstImport = people.length === 0
  const peopleByName = useMemo(() =>
    new Map(people.map(person => [employeeNameKey(person.name), person])), [people])
  const workIqPreview = workIqEmployees.map(employee => ({
    employee,
    match: peopleByName.get(employeeNameKey(`${employee.firstName} ${employee.lastName}`)),
    hasUpdates: employee.level !== null || employee.tenureAtLevelMonths !== null,
  }))
  const nameMatchCount = workIqPreview.filter(item => item.match).length
  const updateCount = isFirstImport
    ? workIqEmployees.length
    : workIqPreview.filter(item => item.match && item.hasUpdates).length

  const retrieve = async () => {
    setRetrieving(true)
    setError('')
    try {
      const employees = await talentData.retrieveDirectReports()
      setWorkIqEmployees(employees)
      if (!employees.length) setError('WorkIQ returned no direct reports.')
    } catch (retrieveError) {
      setWorkIqEmployees([])
      setError(retrieveError instanceof Error ? retrieveError.message : 'Employees could not be retrieved from WorkIQ.')
    } finally {
      setRetrieving(false)
    }
  }

  const apply = async () => {
    setApplying(true)
    setError('')
    try {
      await applyWorkIqEmployees(workIqEmployees)
      close()
    } catch (applyError) {
      setError(applyError instanceof Error ? applyError.message : 'WorkIQ employee updates could not be saved.')
      setApplying(false)
    }
  }

  return <div className="modal-backdrop" onMouseDown={close}><div className="modal" onMouseDown={e => e.stopPropagation()}>
    <div className="modal-head"><div><span className="modal-icon"><CloudUpload /></span><div><h2>Import team data</h2><p>Preview and validate changes before anything is updated.</p></div></div><button className="icon-button" onClick={close}><X /></button></div>
    <div className="source-options">
      <button type="button" className={`source ${source === 'excel' ? 'active' : ''}`} onClick={() => { setSource('excel'); setError('') }}><FileText /><span><b>Offline Excel workbook</b><small>Employees, assessments, evidence, goals, and actions</small></span>{source === 'excel' && <Check />}</button>
      <button type="button" className={`source ${source === 'workiq' ? 'active' : ''}`} onClick={() => { setSource('workiq'); setError('') }}><Users /><span><b>Copilot + WorkIQ</b><small>{isFirstImport ? 'Create My team from direct reports' : 'Update matching employees’ level and tenure at level'}</small></span>{source === 'workiq' && <Check />}</button>
    </div>
    {source === 'excel' ? <>
      <div className="steps"><span className="active">1 <b>Select workbook</b></span><i /><span>2 <b>Validate</b></span><i /><span>3 <b>Save to SQLite</b></span></div>
      <div className="sample-downloads"><span>Start here:</span><a href="./mock-data/talent-compass-template.xlsx" download>Download Excel template</a></div>
      <label className={`drop-zone ${fileName ? 'has-file' : ''}`}><input type="file" accept=".xlsx" onChange={chooseFile} /><Upload /><strong>{fileName || 'Choose your completed Excel workbook'}</strong><span>{fileName ? 'Ready to validate and migrate into SQLite' : 'XLSX · used only as an import source'}</span></label>
      <label className="photo-picker"><input type="file" accept="image/*" multiple onChange={choosePhotos} /><span><b>{photoCount ? `${photoCount} local photos selected` : 'Optional: select employee photos'}</b><small>Photo filenames must match the photo_file column.</small></span></label>
      <div className="import-rule"><ShieldCheck /><span><b>Offline SQLite mode.</b> Validated data is stored transactionally on this device. The workbook remains an optional migration and bulk-import source.</span></div>
      <div className="modal-actions"><button className="secondary" onClick={close}>Cancel</button><button className="primary" disabled={!fileName} onClick={() => void importWorkbook()}>Validate & load workbook <ChevronRight size={16} /></button></div>
    </> : <>
      <div className="workiq-import">
        <div className="import-rule"><ShieldCheck /><span><b>Read-only organizational lookup.</b> Talent Compass runs the authenticated GitHub Copilot CLI locally and asks WorkIQ only for direct-report names, levels, and tenure at level. An AI request is consumed.</span></div>
        {!workIqEmployees.length && <button type="button" className="workiq-retrieve primary" disabled={retrieving} onClick={() => void retrieve()}>{retrieving ? 'Retrieving from WorkIQ…' : 'Retrieve direct reports'}</button>}
        {!!workIqEmployees.length && <div className="workiq-preview">
          <div className="workiq-preview-head"><strong>Retrieved employees</strong><span>{isFirstImport ? `${workIqEmployees.length} will be created` : `${nameMatchCount} of ${workIqEmployees.length} matched · ${updateCount} with updates`}</span></div>
          {workIqPreview.map(({ employee, match, hasUpdates }) => <div className="workiq-preview-row" key={`${employee.firstName}-${employee.lastName}`}>
            <div><strong>{employee.firstName} {employee.lastName}</strong><small>{isFirstImport ? 'New My team employee' : match ? `Matches ${match.name}` : 'No exact My team match'}</small></div>
            <span>{employee.level ?? 'Level unavailable'}</span>
            <span>{employee.tenureAtLevelMonths === null ? 'Tenure unavailable' : `${employee.tenureAtLevelMonths} months`}</span>
            <em className={isFirstImport || match && hasUpdates ? 'matched' : ''}>{isFirstImport ? 'Will create' : match && hasUpdates ? 'Will update' : match ? 'No values' : 'Skipped'}</em>
          </div>)}
          <button type="button" className="text-button workiq-refresh" onClick={() => void retrieve()} disabled={retrieving}>{retrieving ? 'Refreshing…' : 'Retrieve again'}</button>
        </div>}
        {error && <div className="drawer-error"><CircleAlert size={15} />{error}</div>}
      </div>
      <div className="modal-actions"><button className="secondary" onClick={close}>Cancel</button><button className="primary" disabled={!updateCount || applying || retrieving} onClick={() => void apply()}>{applying ? (isFirstImport ? 'Creating…' : 'Updating…') : isFirstImport ? `Create ${updateCount || ''} ${updateCount === 1 ? 'employee' : 'employees'}` : `Update ${updateCount || ''} matched ${updateCount === 1 ? 'employee' : 'employees'}`}</button></div>
    </>}
  </div></div>
}

function CategoryFeedbackDrawer({ category, profile, close, onDelete, onUpdate }: {
  category: string
  profile: Profile
  close: () => void
  onDelete: (entryId: string) => Promise<void>
  onUpdate: (entryId: string, description: string, score: number) => Promise<void>
}) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const assessment = profile.assessment.find(item => item.dimension === category)
  const entries = (profile.feedbackEntries ?? [])
    .filter(entry => entry.category === category && entry.score !== null)
    .sort((a, b) => b.date.localeCompare(a.date))
  const legacyCount = Math.max(0, (assessment?.evidence ?? 0) - entries.length)

  const updateEntry = async (event: React.FormEvent<HTMLFormElement>, entryId: string) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    try {
      setError('')
      await onUpdate(entryId, String(data.get('description')), Number(data.get('score')))
      setEditingId(null)
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Feedback could not be updated.')
    }
  }

  return <div className="drawer-backdrop" onMouseDown={close}><aside className="drawer category-drawer" onMouseDown={event => event.stopPropagation()}>
    <div className="modal-head"><div><span className="modal-icon"><MessageSquareText /></span><div><h2>{category} feedback</h2><p>Current category score: {assessment?.current.toFixed(1) ?? '0.0'} / 5.0</p></div></div><button className="icon-button" onClick={close}><X /></button></div>
    <div className="category-feedback-list">
      {!entries.length && !legacyCount && <div className="empty-feedback">No feedback has been mapped to this category.</div>}
      {entries.map(entry => editingId === entry.id
        ? <form className="category-feedback-row editing" key={entry.id} onSubmit={event => void updateEntry(event, entry.id)}>
          <label>Feedback text<textarea name="description" defaultValue={entry.description} required /></label>
          <label>Score<input name="score" type="number" min="0" max="5" step="any" inputMode="decimal" defaultValue={entry.score ?? ''} required /></label>
          <div className="feedback-row-actions"><button type="button" className="secondary" onClick={() => setEditingId(null)}>Cancel</button><button className="primary">Save changes</button></div>
        </form>
        : <article className="category-feedback-row" key={entry.id}>
          <div><p>{entry.description}</p><small>{entry.date || 'Date not set'}</small></div>
          <strong>{entry.score?.toFixed(1)}</strong>
          <div className="feedback-row-actions"><button type="button" className="edit-row" onClick={() => { setError(''); setEditingId(entry.id) }}><Pencil size={13} /> Edit</button><button type="button" className="delete-row" onClick={() => void onDelete(entry.id)}><Trash2 size={13} /> Delete</button></div>
        </article>)}
      {legacyCount > 0 && <div className="legacy-feedback-note"><ShieldCheck size={15} /><span><b>{legacyCount} legacy feedback {legacyCount === 1 ? 'item' : 'items'}</b> cannot be displayed or edited because line-level text and score metadata were not stored.</span></div>}
      {error && <div className="drawer-error"><CircleAlert size={15} />{error}</div>}
    </div>
  </aside></div>
}

function EvidenceDrawer({ close, onSave }: { close: () => void; onSave: (evidence: EvidenceInput) => void }) {
  const [category, setCategory] = useState(dimensions[0])
  const [classification, setClassification] = useState<EvidenceInput['classification']>('positive')
  const today = new Date()
  const currentDate = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, '0'),
    String(today.getDate()).padStart(2, '0'),
  ].join('-')
  const isPromotionEvidence = category === 'Promotion evidence'

  return <div className="drawer-backdrop" onMouseDown={close}><aside className="drawer" onMouseDown={e => e.stopPropagation()}><div className="modal-head"><div><span className="modal-icon"><Sparkles /></span><div><h2>Add impact evidence</h2><p>Capture evidence and score it against the selected category.</p></div></div><button className="icon-button" onClick={close}><X /></button></div>
    <form onSubmit={e => {
      e.preventDefault()
      const data = new FormData(e.currentTarget)
      onSave({
        category,
        classification: isPromotionEvidence ? 'promotion' : classification,
        description: String(data.get('description')).trim(),
        score: isPromotionEvidence ? null : Number(data.get('score')),
        date: String(data.get('date')),
      })
    }}><label>Evidence category<select value={category} onChange={e => setCategory(e.target.value)}>{[...dimensions, 'Promotion evidence'].map(option => <option key={option}>{option}</option>)}</select></label>
      <label>Impact classification<select value={isPromotionEvidence ? 'promotion' : classification} disabled={isPromotionEvidence} onChange={e => setClassification(e.target.value as EvidenceInput['classification'])}><option value="positive">Positive impact</option><option value="improve">Area for improvement</option><option value="promotion" disabled>Promotion case</option></select></label>
      <label>Concise evidence description<textarea name="description" placeholder="Describe the problem, personal contribution, measurable outcome, and leverage created…" required /></label>
      <div className="form-row"><label>Date<input type="date" name="date" defaultValue={currentDate} required /></label><label>{isPromotionEvidence ? 'Category score' : `${category} score`}<input
        type="number"
        name="score"
        min="0"
        max="5"
        step="any"
        inputMode="decimal"
        placeholder={isPromotionEvidence ? 'Not applicable' : '0–5.0'}
        disabled={isPromotionEvidence}
        required={!isPromotionEvidence}
        onInput={e => {
          const input = e.currentTarget
          const score = input.valueAsNumber
          input.setCustomValidity(input.value && (Number.isNaN(score) || score < 0 || score > 5)
            ? 'Enter a numeric score from 0 to 5.0.'
            : '')
        }}
        onInvalid={e => e.currentTarget.setCustomValidity('Enter a numeric score from 0 to 5.0.')}
      /></label></div>
      <div className="sensitivity-hint"><ShieldCheck /><span><b>Who can view this?</b> You and authorized leaders with direct-report scope.</span></div>
      <div className="modal-actions"><button type="button" className="secondary" onClick={close}>Cancel</button><button className="primary">Save evidence</button></div></form>
  </aside></div>
}

export default App
