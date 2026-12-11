import { useEffect, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import {
  faCalendarDays,
  faCheck,
  faClock,
  faFileArrowUp,
  faFilePdf,
  faFloppyDisk,
  faBook,
  faDownload,
  faEye,
  faLayerGroup,
  faPen,
  faPlus,
  faPrint,
  faTrash,
  faTriangleExclamation,
  faXmark,
} from '@fortawesome/free-solid-svg-icons'
import { save as saveDialog } from '@tauri-apps/plugin-dialog'
import { writeFile } from '@tauri-apps/plugin-fs'
import { jsPDF } from 'jspdf'
import {
  defaultTimetablePreferences,
  deleteTimetableDocument,
  deleteVenueDictionaryEntry,
  initializeTimetables,
  isDesktopVault,
  saveFile,
  saveTimetableDocument,
  saveTimetablePreferences,
  saveVenueDictionaryEntry,
  timetableDays,
} from './lib/vault'
import type {
  TimetableDay,
  TimetableDocument,
  TimetablePreferences,
  TimetableSession,
  TimetableVenueReview,
  VenueDictionaryEntry,
} from './lib/vault'
import { extractTimetable, mapTimetableRows, normalizeTimetableTime, timetableColumnName } from './lib/timetable'
import { dayFromTimetableText } from './lib/timetableDate'
import type { TimetableColumnMapping } from './lib/timetable'
import { normalizeVenueName } from './lib/venueRecognition'
import './TimetableOrganizer.css'

const palettes: Record<TimetablePreferences['theme'], string[]> = {
  'blue-green': ['#dbeafe', '#d1fae5', '#e0e7ff', '#fef3c7', '#fce7f3', '#cffafe'],
  'blue-orange': ['#dbeafe', '#ffedd5', '#e0e7ff', '#fef3c7', '#fce7f3', '#dcfce7'],
  purple: ['#ede9fe', '#ddd6fe', '#f3e8ff', '#e0e7ff', '#fae8ff', '#dbeafe'],
  neutral: ['#e5e7eb', '#f3f4f6', '#d1d5db', '#e7e5e4', '#e5e7eb', '#f5f5f4'],
}

const themeForegrounds: Record<TimetablePreferences['theme'], string[]> = {
  'blue-green': ['#1e40af', '#047857', '#4338ca', '#92400e', '#9d174d', '#0e7490'],
  'blue-orange': ['#1e40af', '#c2410c', '#4338ca', '#92400e', '#9d174d', '#15803d'],
  purple: ['#6d28d9', '#5b21b6', '#7e22ce', '#4338ca', '#a21caf', '#1d4ed8'],
  neutral: ['#374151', '#4b5563', '#52525b', '#57534e', '#374151', '#44403c'],
}

function normalizedCode(value: string): string {
  return value.replace(/\s+/g, '').toUpperCase()
}

function normalizeSessionTimes(session: TimetableSession): TimetableSession {
  return {
    ...session,
    startTime: normalizeTimetableTime(session.startTime) || session.startTime,
    endTime: normalizeTimetableTime(session.endTime) || session.endTime,
  }
}

function hasLegacyNoonEnd(session: TimetableSession): boolean {
  const startTime = normalizeTimetableTime(session.startTime)
  const [hours, minutes] = startTime.split(':').map(Number)
  const startMinutes = hours * 60 + minutes
  return session.endTime.trim() === '00:00' && startMinutes >= 360 && startMinutes < 720
}

function normalizeDocumentTimes(document: TimetableDocument): TimetableDocument {
  return {
    ...document,
    sessions: document.sessions.map((session) => {
      const normalized = normalizeSessionTimes(session)
      return hasLegacyNoonEnd(session) ? { ...normalized, endTime: '12:00' } : normalized
    }),
  }
}

function canonicalVenueKey(value: string): string {
  return value.trim().toUpperCase().replace(/[\s-]+/g, '')
}

function needsVenueReview(session: TimetableSession): boolean {
  return session.venueStatus !== 'Confirmed' &&
    session.venueStatus !== 'Manually Added' &&
    Boolean(session.venue.trim() || session.venueCandidates?.length)
}

function recognizeVenueCandidates(candidates: TimetableSession['venueCandidates'], venues: VenueDictionaryEntry[]) {
  return (candidates ?? []).map((candidate) => ({
    ...candidate,
    recognized: venues.some((venue) => venue.active && [venue.canonicalName, ...venue.aliases]
      .some((alias) => canonicalVenueKey(alias) === canonicalVenueKey(candidate.canonicalName))),
  }))
}

function refreshVenueSessions(sessions: TimetableSession[], venues: VenueDictionaryEntry[]): TimetableSession[] {
  return sessions.map((session) => {
    const venueCandidates = recognizeVenueCandidates(session.venueCandidates, venues)
    const hasUnrecognized = venueCandidates.some((candidate) => !candidate.recognized)
    const venueStatus = hasUnrecognized && session.venueStatus !== 'Manually Added'
      ? 'Unrecognized'
      : !hasUnrecognized && session.venueStatus === 'Unrecognized'
        ? 'Needs Review'
        : session.venueStatus
    return { ...session, venueCandidates, venueStatus }
  })
}

function refreshVenueReviews(reviews: TimetableVenueReview[], venues: VenueDictionaryEntry[]): TimetableVenueReview[] {
  return reviews.map((review) => {
    const candidates = recognizeVenueCandidates(review.candidates, venues)
    const hasUnrecognized = candidates.some((candidate) => !candidate.recognized)
    const status = hasUnrecognized
      ? 'Unrecognized'
      : !hasUnrecognized && review.status === 'Unrecognized'
        ? 'Needs Review'
        : review.status
    return { ...review, candidates, status }
  })
}

function refreshVenueRecognition(document: TimetableDocument, venues: VenueDictionaryEntry[]): TimetableDocument {
  const sessions = refreshVenueSessions(document.sessions, venues)
  const venueReviews = document.venueReviews ? refreshVenueReviews(document.venueReviews, venues) : undefined
  return { ...document, sessions, venueReviews }
}

function parseVenueCsv(text: string): VenueDictionaryEntry[] {
  const rows = text.split(/\r?\n/).filter((line) => line.trim())
  if (!rows.length) return []
  const parseRow = (line: string) => {
    const values: string[] = []
    let value = ''
    let quoted = false
    for (let index = 0; index < line.length; index += 1) {
      const character = line[index]
      if (character === '"' && line[index + 1] === '"' && quoted) {
        value += '"'
        index += 1
      } else if (character === '"') quoted = !quoted
      else if (character === ',' && !quoted) {
        values.push(value.trim())
        value = ''
      } else value += character
    }
    values.push(value.trim())
    return values
  }
  const headers = parseRow(rows[0]).map((header) => header.toLowerCase())
  const canonicalIndex = headers.findIndex((header) => ['canonical name', 'canonical_name', 'venue', 'name'].includes(header))
  const aliasIndex = headers.findIndex((header) => ['aliases', 'alternative names'].includes(header))
  const capacityIndex = headers.findIndex((header) => header === 'capacity')
  const descriptionIndex = headers.findIndex((header) => header === 'description')
  const dataRows = canonicalIndex >= 0 ? rows.slice(1) : rows
  return dataRows.flatMap((line) => {
    const values = parseRow(line)
    const canonicalName = normalizeVenueName(values[canonicalIndex >= 0 ? canonicalIndex : 0] ?? '')
    if (!canonicalName) return []
    const capacityText = values[capacityIndex] ?? ''
    const capacity = capacityText ? Number(capacityText) : null
    if (capacityText && (!Number.isInteger(capacity) || (capacity ?? 0) <= 0)) {
      throw new Error(`Invalid capacity for ${canonicalName}: use a positive whole number or leave it blank.`)
    }
    return [{
      id: crypto.randomUUID(),
      canonicalName,
      aliases: (values[aliasIndex] ?? '').split(/[;|]/).map((alias) => alias.trim()).filter(Boolean),
      capacity,
      description: values[descriptionIndex] ?? '',
      active: true,
    }]
  })
}

function parseVenueJson(value: unknown, existing: VenueDictionaryEntry[]): VenueDictionaryEntry[] {
  if (!Array.isArray(value)) throw new Error('Venue dictionary JSON must contain a list of venues.')
  return value.map((rawItem, index) => {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
      throw new Error(`Venue entry ${index + 1} must be an object.`)
    }
    const item = rawItem as Record<string, unknown>
    const rawName = item.canonicalName ?? item.canonical_name ?? item.venue ?? item.name
    if (typeof rawName !== 'string' || !normalizeVenueName(rawName)) {
      throw new Error(`Venue entry ${index + 1} needs a canonical name.`)
    }
    const canonicalName = normalizeVenueName(rawName)
    const rawAliases = item.aliases ?? item.alias
    let aliases: string[] = []
    if (Array.isArray(rawAliases)) {
      aliases = rawAliases.map((alias, aliasIndex) => {
        if (typeof alias !== 'string') throw new Error(`Alias ${aliasIndex + 1} for ${canonicalName} must be text.`)
        return alias.trim()
      }).filter(Boolean)
    } else if (typeof rawAliases === 'string') {
      aliases = rawAliases.split(/[;,|]/).map((alias) => alias.trim()).filter(Boolean)
    } else if (rawAliases !== undefined && rawAliases !== null) {
      throw new Error(`Aliases for ${canonicalName} must be text or a list of text.`)
    }
    const rawCapacity = item.capacity
    const capacity = rawCapacity === undefined || rawCapacity === null || rawCapacity === ''
      ? null
      : typeof rawCapacity === 'number' || typeof rawCapacity === 'string'
        ? Number(rawCapacity)
        : Number.NaN
    if (capacity !== null && (!Number.isInteger(capacity) || capacity <= 0)) {
      throw new Error(`Invalid capacity for ${canonicalName}: use a positive whole number or leave it blank.`)
    }
    const description = item.description ?? ''
    if (typeof description !== 'string') throw new Error(`Description for ${canonicalName} must be text.`)
    const rawActive = item.active ?? item.is_active
    let active = true
    if (rawActive !== undefined) {
      if (typeof rawActive !== 'boolean' &&
        rawActive !== 1 && rawActive !== 0 &&
        rawActive !== '1' && rawActive !== '0' &&
        rawActive !== 'true' && rawActive !== 'false') {
        throw new Error(`Active flag for ${canonicalName} must be a boolean.`)
      }
      active = rawActive === true || rawActive === 1 || rawActive === '1' || rawActive === 'true'
    }
    const existingEntry = existing.find((venue) => canonicalVenueKey(venue.canonicalName) === canonicalVenueKey(canonicalName))
    return {
      id: existingEntry?.id ?? crypto.randomUUID(),
      canonicalName,
      aliases: [...new Set(aliases)],
      capacity,
      description,
      active,
    }
  })
}

function errorMessage(cause: unknown, fallback: string): string {
  if (cause instanceof Error) return cause.message
  if (typeof cause === 'string') return cause
  if (cause && typeof cause === 'object' && 'message' in cause && typeof cause.message === 'string') {
    return cause.message
  }
  return fallback
}

function blankSession(): TimetableSession {
  return {
    id: crypto.randomUUID(),
    day: 'Monday',
    date: '',
    startTime: '',
    endTime: '',
    courseCode: '',
    courseName: '',
    venue: '',
    lecturer: '',
  }
}

function sessionMinutes(value: string): number {
  const normalized = normalizeTimetableTime(value)
  if (!normalized) return -1
  const [hours, minutes] = normalized.split(':').map(Number)
  return Number.isFinite(hours) && Number.isFinite(minutes) ? hours * 60 + minutes : -1
}

function overlaps(left: TimetableSession, right: TimetableSession): boolean {
  return left.day === right.day &&
    (!left.date || !right.date || left.date === right.date) &&
    sessionMinutes(left.startTime) >= 0 &&
    sessionMinutes(left.endTime) > sessionMinutes(left.startTime) &&
    sessionMinutes(right.startTime) >= 0 &&
    sessionMinutes(right.endTime) > sessionMinutes(right.startTime) &&
    sessionMinutes(left.startTime) < sessionMinutes(right.endTime) &&
    sessionMinutes(right.startTime) < sessionMinutes(left.endTime)
}

function sessionSort(left: TimetableSession, right: TimetableSession): number {
  return timetableDays.indexOf(left.day) - timetableDays.indexOf(right.day) ||
    (left.date ?? '').localeCompare(right.date ?? '') ||
    left.startTime.localeCompare(right.startTime) ||
    left.courseCode.localeCompare(right.courseCode)
}

function formatSessionDate(value: string): string {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value
}

function courseColor(code: string, preferences: TimetablePreferences): string {
  const saved = preferences.courseColors?.[normalizedCode(code)]
  if (saved) return saved
  const index = [...normalizedCode(code)].reduce((sum, character) => sum + character.charCodeAt(0), 0) % palettes[preferences.theme].length
  return palettes[preferences.theme][index]
}

function readableTextColor(background: string): string {
  const match = background.match(/^#?([a-f\d]{6})$/i)
  if (!match) return '#17243b'
  const channels = [0, 2, 4].map((index) => Number.parseInt(match[1].slice(index, index + 2), 16) / 255)
  const luminance = channels
    .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
    .reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0)
  const darkContrast = (luminance + 0.05) / 0.05
  const lightContrast = 1.05 / (luminance + 0.05)
  return lightContrast > darkContrast ? '#ffffff' : '#17243b'
}

function courseForeground(code: string, preferences: TimetablePreferences): string {
  const saved = preferences.courseColors?.[normalizedCode(code)]
  if (saved) return readableTextColor(saved)
  const index = [...normalizedCode(code)].reduce((sum, character) => sum + character.charCodeAt(0), 0) % themeForegrounds[preferences.theme].length
  return themeForegrounds[preferences.theme][index]
}

export default function TimetableOrganizer() {
  const [documents, setDocuments] = useState<TimetableDocument[]>([])
  const [venues, setVenues] = useState<VenueDictionaryEntry[]>([])
  const [preferences, setPreferences] = useState<TimetablePreferences>(defaultTimetablePreferences)
  const [selectedDocumentId, setSelectedDocumentId] = useState('')
  const [sessions, setSessions] = useState<TimetableSession[]>([])
  const [venueReviews, setVenueReviews] = useState<TimetableVenueReview[]>([])
  const [showVenueTools, setShowVenueTools] = useState(false)
  const [showVenueReview, setShowVenueReview] = useState(false)
  const [venueSearch, setVenueSearch] = useState('')
  const [venueNameInput, setVenueNameInput] = useState('')
  const [venueAliasesInput, setVenueAliasesInput] = useState('')
  const [venueCapacityInput, setVenueCapacityInput] = useState('')
  const [venueDescriptionInput, setVenueDescriptionInput] = useState('')
  const [editingVenueId, setEditingVenueId] = useState('')
  const [pendingDeleteVenueId, setPendingDeleteVenueId] = useState('')
  const [venueInput, setVenueInput] = useState<Record<string, string>>({})
  const [reviewCourseInput, setReviewCourseInput] = useState<Record<string, string>>({})
  const [sourceRows, setSourceRows] = useState<string[][]>([])
  const [columnMapping, setColumnMapping] = useState<TimetableColumnMapping>({})
  const [courseInput, setCourseInput] = useState('')
  const [courseCodes, setCourseCodes] = useState<string[]>([])
  const [dayFilter, setDayFilter] = useState('')
  const [fromTime, setFromTime] = useState('')
  const [toTime, setToTime] = useState('')
  const [lecturerFilter, setLecturerFilter] = useState('')
  const [title, setTitle] = useState('')
  const [semester, setSemester] = useState('')
  const [showFilteredSaveDialog, setShowFilteredSaveDialog] = useState(false)
  const [filteredSaveName, setFilteredSaveName] = useState('')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [message, setMessage] = useState('')
  const [warning, setWarning] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    void initializeTimetables()
      .then((state) => {
        if (!active) return
        const documents = state.documents.map((document) =>
          refreshVenueRecognition(normalizeDocumentTimes(document), state.venues),
        )
        setDocuments(documents)
        setVenues(state.venues)
        setPreferences(state.preferences)
        const adjustedSessions = state.documents.reduce(
          (count, document) => count + document.sessions.filter(hasLegacyNoonEnd).length,
          0,
        )
        if (adjustedSessions) {
          setMessage(`Corrected ${adjustedSessions} previously saved daytime end time${adjustedSessions === 1 ? '' : 's'} from 12:00 AM to 12:00 PM. Save the timetable to keep the correction.`)
        }
        const latest = documents[0]
        if (latest) {
          setSelectedDocumentId(latest.id)
          setSessions(latest.sessions)
          setVenueReviews(latest.venueReviews ?? [])
          setTitle(latest.title)
          setSemester(latest.semester)
        }
      })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Could not load saved timetables.'))
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const selectedDocument = documents.find((document) => document.id === selectedDocumentId)
  const availableDays = useMemo(() => timetableDays.filter((day) => sessions.some((session) => session.day === day)), [sessions])
  const availableLecturers = useMemo(() => [...new Set(sessions.map((session) => session.lecturer.trim()).filter(Boolean))].sort(), [sessions])
  const filteredSessions = useMemo(() => sessions
    .filter((session) => session.courseCode.trim() || session.courseName.trim() || session.venue.trim() || session.lecturer.trim() || session.startTime || session.endTime)
    .filter((session) => !courseCodes.length || courseCodes.some((code) => normalizedCode(code) === normalizedCode(session.courseCode)))
    .filter((session) => !dayFilter || session.day === dayFilter)
    .filter((session) => !lecturerFilter || normalizedCode(session.lecturer) === normalizedCode(lecturerFilter))
    .filter((session) => !fromTime || sessionMinutes(session.endTime) > sessionMinutes(fromTime))
    .filter((session) => !toTime || sessionMinutes(session.startTime) < sessionMinutes(toTime))
    .sort(sessionSort), [sessions, courseCodes, dayFilter, lecturerFilter, fromTime, toTime])
  const conflicts = useMemo(() => {
    if (courseCodes.length < 2) return []
    const pairs: Array<[TimetableSession, TimetableSession]> = []
    for (let left = 0; left < filteredSessions.length; left += 1) {
      for (let right = left + 1; right < filteredSessions.length; right += 1) {
        if (
          normalizedCode(filteredSessions[left].courseCode) !== normalizedCode(filteredSessions[right].courseCode) &&
          overlaps(filteredSessions[left], filteredSessions[right])
        ) {
          pairs.push([filteredSessions[left], filteredSessions[right]])
        }
      }
    }
    return pairs
  }, [filteredSessions, courseCodes.length])
  const courseCodesInDocument = useMemo(
    () => [...new Set(sessions.map((session) => normalizedCode(session.courseCode)).filter(Boolean))].sort((left, right) => left.localeCompare(right)),
    [sessions],
  )

  const selectDocument = (document: TimetableDocument) => {
    const normalizedDocument = normalizeDocumentTimes(document)
    const adjustedSessions = document.sessions.filter(hasLegacyNoonEnd).length
    setSelectedDocumentId(document.id)
    setSessions(normalizedDocument.sessions)
    setVenueReviews(normalizedDocument.venueReviews ?? [])
    setSourceRows([])
    setColumnMapping({})
    setTitle(normalizedDocument.title)
    setSemester(normalizedDocument.semester)
    setCourseCodes([])
    setDayFilter('')
    setFromTime('')
    setToTime('')
    setLecturerFilter('')
    setEditing(false)
    setError('')
    setWarning('')
    setMessage(adjustedSessions
      ? `Corrected ${adjustedSessions} previously saved daytime end time${adjustedSessions === 1 ? '' : 's'} from 12:00 AM to 12:00 PM. Save the timetable to keep the correction.`
      : '')
  }

  const uploadDocument = async (file?: File) => {
    if (!file) return
    if (!['docx', 'pdf', 'xlsx'].includes(file.name.split('.').pop()?.toLowerCase() ?? '')) {
      setError('Choose a DOCX, PDF or XLSX timetable file.')
      return
    }
    if (file.size > 25 * 1024 * 1024) {
      setError('Timetable documents are limited to 25 MB.')
      return
    }
    setBusy(true)
    setError('')
    setWarning('')
    setMessage('')
    setProgress('Saving the original document locally...')
    let failedStage = 'save the original file locally'
    try {
      const fileEntry = await saveFile(file)
      failedStage = 'save timetable details in the local database'
      let extracted: Awaited<ReturnType<typeof extractTimetable>> | undefined
      let extractionError = ''
      try {
        extracted = await extractTimetable(file, setProgress, venues)
      } catch (cause) {
        extractionError = cause instanceof Error ? cause.message : 'The document could not be read.'
      }
      const document: TimetableDocument = {
        id: crypto.randomUUID(),
        fileId: fileEntry.id,
        fileName: fileEntry.name,
        title: file.name.replace(/\.[^.]+$/, ''),
        semester: '',
        importedAt: new Date().toISOString(),
        sessions: extracted?.sessions ?? [],
        venueReviews: extracted?.venueReviews ?? [],
      }
      await saveTimetableDocument(document)
      setDocuments((current) => [document, ...current])
      selectDocument(document)
      setWarning(extracted?.warnings.join(' ') ?? '')
      setSourceRows(extracted?.rows ?? [])
      setColumnMapping({})
      setEditing(!document.sessions.length)
      if (extractionError) {
        setError(`${extractionError} The original file is saved; enter timetable sessions manually below.`)
      } else if (!document.sessions.length && document.venueReviews?.length) {
        setMessage(`No course sessions were identified, but found ${document.venueReviews.length} venue-only source cell${document.venueReviews.length === 1 ? '' : 's'}. Assign a course code to each reviewed cell below.`)
      } else if (!document.sessions.length) {
        setError('No complete timetable rows were recognized. The original file is saved; correct the rows or add sessions manually.')
      } else {
        const candidates = [
          ...document.sessions.flatMap((session) => session.venueCandidates ?? []),
          ...(document.venueReviews ?? []).flatMap((review) => review.candidates),
        ]
        const venueCount = new Set(candidates.map((candidate) => canonicalVenueKey(candidate.canonicalName))).size
        const reviewCount = document.sessions.filter(needsVenueReview).length +
          (document.venueReviews ?? []).filter((review) => review.status !== 'Confirmed').length
        const venueNote = venueCount ? ` Detected ${venueCount} unique venue name${venueCount === 1 ? '' : 's'}; ${reviewCount} item${reviewCount === 1 ? '' : 's'} need review.` : ''
        setMessage(`Imported the original document and found ${document.sessions.length} session${document.sessions.length === 1 ? '' : 's'}${extracted?.usedOcr ? ' using offline English OCR' : ''}. Review and correct them below.${venueNote}`)
      }
      setProgress('')
    } catch (cause) {
      setError(`Could not ${failedStage}: ${errorMessage(cause, 'The storage operation failed for an unknown reason.')}`)
      setProgress('')
    } finally {
      setBusy(false)
    }
  }

  const updateSession = (id: string, updates: Partial<TimetableSession>) => {
    setSessions((current) => current.map((session) => session.id === id ? { ...session, ...updates } : session))
  }

  const saveVenue = async () => {
    const canonicalName = normalizeVenueName(venueNameInput)
    if (!canonicalName) {
      setError('Enter a venue name.')
      return
    }
    const aliases = [...new Set(venueAliasesInput.split(/[;,|]/).map((alias) => alias.trim()).filter(Boolean))]
    const capacity = venueCapacityInput.trim() ? Number(venueCapacityInput) : null
    if (capacity !== null && (!Number.isInteger(capacity) || capacity <= 0)) {
      setError('Capacity must be a positive whole number or left blank.')
      return
    }
    const entry: VenueDictionaryEntry = {
      id: editingVenueId || crypto.randomUUID(),
      canonicalName,
      aliases,
      capacity,
      description: venueDescriptionInput.trim(),
      active: venues.find((venue) => venue.id === editingVenueId)?.active ?? true,
    }
    const duplicate = venues.find((venue) => venue.id !== entry.id &&
      [venue.canonicalName, ...venue.aliases].some((name) =>
        [entry.canonicalName, ...entry.aliases].some((candidate) => canonicalVenueKey(name) === canonicalVenueKey(candidate))))
    if (duplicate) {
      setError(`That venue name or alias already belongs to ${duplicate.canonicalName}.`)
      return
    }
    try {
      await saveVenueDictionaryEntry(entry)
      const next = [entry, ...venues.filter((venue) => venue.id !== entry.id)]
      setVenues(next)
      setDocuments((current) => current.map((document) => refreshVenueRecognition(document, next)))
      setSessions((current) => refreshVenueSessions(current, next))
      setVenueReviews((current) => refreshVenueReviews(current, next))
      setVenueNameInput('')
      setVenueAliasesInput('')
      setVenueCapacityInput('')
      setVenueDescriptionInput('')
      setEditingVenueId('')
      setError('')
      setMessage(`${canonicalName} saved in the local Venue Dictionary.`)
    } catch (cause) {
      setError(`Could not save the venue: ${errorMessage(cause, 'The local storage operation failed.')}`)
    }
  }

  const editVenue = (venue: VenueDictionaryEntry) => {
    setEditingVenueId(venue.id)
    setVenueNameInput(venue.canonicalName)
    setVenueAliasesInput(venue.aliases.join(', '))
    setVenueCapacityInput(venue.capacity?.toString() ?? '')
    setVenueDescriptionInput(venue.description)
  }

  const removeVenue = async (venue: VenueDictionaryEntry) => {
    try {
      await deleteVenueDictionaryEntry(venue.id)
      const next = venues.filter((item) => item.id !== venue.id)
      setVenues(next)
      setPendingDeleteVenueId('')
      setDocuments((current) => current.map((document) => refreshVenueRecognition(document, next)))
      setSessions((current) => refreshVenueSessions(current, next))
      setVenueReviews((current) => refreshVenueReviews(current, next))
      setMessage(`${venue.canonicalName} removed from the local Venue Dictionary.`)
      setError('')
    } catch (cause) {
      setError(`Could not remove the venue: ${errorMessage(cause, 'The local storage operation failed.')}`)
    }
  }

  const importVenueDictionary = async (file?: File) => {
    if (!file) return
    try {
      const fileText = await file.text()
      const entries = file.name.toLowerCase().endsWith('.json')
        ? parseVenueJson(JSON.parse(fileText) as unknown, venues)
        : parseVenueCsv(fileText)
      if (!entries.length) throw new Error('The import contains no venue entries.')
      const importedNames = new Set<string>()
      const staged: VenueDictionaryEntry[] = []
      for (const entry of entries) {
        const entryNames = [entry.canonicalName, ...entry.aliases].map(canonicalVenueKey).filter(Boolean)
        const canonicalKey = canonicalVenueKey(entry.canonicalName)
        if (importedNames.has(canonicalKey)) throw new Error(`The import contains duplicate venue "${entry.canonicalName}".`)
        const conflict = [...venues, ...staged].find((venue) => venue.id !== entry.id &&
          [venue.canonicalName, ...venue.aliases].some((name) => entryNames.includes(canonicalVenueKey(name))))
        if (conflict) throw new Error(`A name or alias for ${entry.canonicalName} already belongs to ${conflict.canonicalName}.`)
        entryNames.forEach((name) => importedNames.add(name))
        staged.push(entry)
      }
      const byName = new Map<string, VenueDictionaryEntry>()
      for (const venue of [...venues, ...entries]) byName.set(canonicalVenueKey(venue.canonicalName), venue)
      const next = [...byName.values()]
      for (const venue of entries) await saveVenueDictionaryEntry(venue)
      setVenues(next)
      setError('')
      setMessage(`Imported ${entries.length} venue${entries.length === 1 ? '' : 's'} into the local dictionary.`)
    } catch (cause) {
      setError(`Could not import venues: ${errorMessage(cause, 'The file could not be read.')}`)
    }
  }

  const exportVenueDictionary = () => {
    const contents = JSON.stringify(venues, null, 2)
    const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }))
    const link = window.document.createElement('a')
    link.href = url
    link.download = 'my-local-vault-venues.json'
    link.click()
    URL.revokeObjectURL(url)
  }

  const confirmSessionVenue = (session: TimetableSession, manually = false) => {
    if (!manually && (!session.venueCandidates?.length || session.venueCandidates.some((candidate) => !candidate.recognized))) {
      setError('Add unrecognized venue names to the dictionary or verify them manually before confirming.')
      return
    }
    updateSession(session.id, { venueStatus: manually ? 'Manually Added' : 'Confirmed' })
    setError('')
  }

  const removeSessionVenueCandidate = (session: TimetableSession, candidateName: string) => {
    const venueCandidates = (session.venueCandidates ?? []).filter((candidate) => candidate.canonicalName !== candidateName)
    updateSession(session.id, {
      venueCandidates,
      venue: venueCandidates.map((candidate) => candidate.canonicalName).join(', '),
      venueStatus: venueCandidates.length ? 'Needs Review' : 'Needs Review',
    })
  }

  const addSessionVenue = (session: TimetableSession) => {
    const canonicalName = normalizeVenueName(venueInput[session.id] ?? '')
    if (!canonicalName) return
    const candidate = { canonicalName, sourceText: canonicalName, recognized: venues.some((venue) =>
      venue.active && [venue.canonicalName, ...venue.aliases].some((alias) => canonicalVenueKey(alias) === canonicalVenueKey(canonicalName))) }
    const venueCandidates = [...(session.venueCandidates ?? []).filter((item) => item.canonicalName !== canonicalName), candidate]
    updateSession(session.id, {
      venueCandidates,
      venue: venueCandidates.map((item) => item.canonicalName).join(', '),
      venueStatus: 'Manually Added',
    })
    setVenueInput((current) => ({ ...current, [session.id]: '' }))
  }

  const addReviewSession = (review: TimetableVenueReview, courseCode: string) => {
    const assignedCourseCode = courseCode.trim()
    if (!assignedCourseCode) return
    setSessions((current) => [...current, {
      id: crypto.randomUUID(),
      day: review.day,
      date: review.date,
      startTime: review.startTime,
      endTime: review.endTime,
      courseCode: assignedCourseCode,
      courseName: '',
      venue: review.candidates.map((candidate) => candidate.canonicalName).join(', '),
      lecturer: '',
      venueStatus: 'Needs Review',
      venueCandidates: review.candidates,
      sourceReference: review.sourceReference,
      sourceText: review.sourceText,
    }])
    setVenueReviews((current) => current.map((item) => item.id === review.id
      ? { ...item, courseCodes: [assignedCourseCode] }
      : item))
    setReviewCourseInput((current) => ({ ...current, [review.id]: '' }))
    setError('')
    setMessage(`Added ${assignedCourseCode} from the venue-only source cell. Review the venue association before saving.`)
  }

  const assignReviewVenue = (review: TimetableVenueReview, courseCode: string) => {
    setSessions((current) => current.map((session) => {
      if (session.sourceReference !== review.sourceReference) return session
      const assigned = session.courseCode === courseCode
      return {
        ...session,
        venue: assigned ? review.candidates.map((candidate) => candidate.canonicalName).join(', ') : '',
        venueCandidates: assigned ? review.candidates : [],
        venueStatus: 'Needs Review',
      }
    }))
    setVenueReviews((current) => current.map((item) => item.id === review.id
      ? { ...item, courseCodes: [courseCode], status: 'Needs Review' }
      : item))
  }

  const markReviewConfirmed = (review: TimetableVenueReview, manually = false) => {
    if (!manually && review.candidates.some((candidate) => !candidate.recognized)) {
      setError('Add unrecognized venues to the dictionary or verify them manually before confirming.')
      return
    }
    setVenueReviews((current) => current.map((item) => item.id === review.id
      ? { ...item, status: 'Confirmed' }
      : item))
    if (review.courseCodes.length === 1) {
      setSessions((current) => current.map((session) => session.sourceReference === review.sourceReference &&
        session.courseCode === review.courseCodes[0] && (session.venueCandidates?.length ?? 0) > 0
        ? { ...session, venueStatus: manually ? 'Manually Added' : 'Confirmed' }
        : session))
    }
  }

  const addReviewCandidateToDictionary = (candidateName: string) => {
    setVenueNameInput(candidateName)
    setVenueAliasesInput('')
    setShowVenueTools(true)
    setMessage(`Review and save "${candidateName}" in the Venue Dictionary to reuse it.`)
  }

  const applyColumnMapping = () => {
    if (columnMapping.courseCode === undefined || columnMapping.day === undefined) {
      setError('Map both the Day and Course code columns before applying the mapping.')
      return
    }
    if (columnMapping.startTime === undefined) {
      setError('Map the Start time column before applying the mapping.')
      return
    }
    const mapped = mapTimetableRows(sourceRows, columnMapping, venues)
    if (!mapped.length) {
      setError('No complete sessions matched that column mapping. Check the day, time and course code columns.')
      return
    }
    setSessions(mapped)
    setEditing(true)
    setError('')
    setMessage(`Mapped ${mapped.length} timetable sessions. Review and save the corrections.`)
  }

  const saveTimetable = async () => {
    if (!selectedDocument) {
      setError('Upload a timetable document before saving changes.')
      return
    }
    const normalizedSessions = sessions.map(normalizeSessionTimes)
    const invalid = normalizedSessions.find((session) => session.courseCode.trim() && (
      !session.startTime || !session.endTime || sessionMinutes(session.startTime) < 0 ||
      sessionMinutes(session.endTime) <= sessionMinutes(session.startTime)
    ))
    if (invalid) {
      setEditing(true)
      setError(`Check the start and end times for ${invalid.courseCode || 'the timetable session'} (${invalid.startTime || 'blank'}–${invalid.endTime || 'blank'}). Use valid times with End after Start.`)
      return
    }
    const savedSessions = normalizedSessions.filter((session) =>
      session.startTime || session.endTime || session.courseCode.trim() || session.courseName.trim() ||
      session.venue.trim() || session.lecturer.trim(),
    )
    setBusy(true)
    setError('')
    try {
      const updated: TimetableDocument = {
        ...selectedDocument,
        title: title.trim() || selectedDocument.fileName,
        semester: semester.trim(),
        sessions: savedSessions,
        venueReviews,
      }
      await saveTimetableDocument(updated)
      setDocuments((current) => current.map((document) => document.id === updated.id ? updated : document))
      setSessions(updated.sessions)
      setEditing(false)
      setMessage('Timetable corrections saved on this device.')
    } catch (cause) {
      setError(`Could not save the timetable: ${errorMessage(cause, 'The storage operation failed for an unknown reason.')}`)
    } finally {
      setBusy(false)
    }
  }

  const saveFilteredTimetable = async () => {
    if (!selectedDocument) {
      setError('Select a saved timetable before saving the filtered output.')
      return
    }
    if (!filteredSessions.length) {
      setError('There are no filtered sessions to save.')
      return
    }
    const filteredTitle = filteredSaveName.trim()
    if (!filteredTitle) {
      setError('Enter a name for the filtered timetable.')
      return
    }

    const filteredDocument: TimetableDocument = {
      id: crypto.randomUUID(),
      fileId: selectedDocument.fileId,
      fileName: selectedDocument.fileName,
      title: filteredTitle,
      semester: semester.trim(),
      importedAt: new Date().toISOString(),
      sessions: filteredSessions.map((session) => ({ ...session, id: crypto.randomUUID() })),
      venueReviews: [],
    }
    setBusy(true)
    setError('')
    try {
      await saveTimetableDocument(filteredDocument)
      setDocuments((current) => [filteredDocument, ...current])
      selectDocument(filteredDocument)
      setShowFilteredSaveDialog(false)
      setMessage(`Saved "${filteredTitle}" with ${filteredDocument.sessions.length} filtered sessions. It is now in Saved timetables.`)
    } catch (cause) {
      setError(`Could not save the filtered timetable: ${errorMessage(cause, 'The storage operation failed for an unknown reason.')}`)
    } finally {
      setBusy(false)
    }
  }

  const addCourseCode = () => {
    const code = normalizedCode(courseInput)
    if (!code) return
    if (courseCodes.some((item) => normalizedCode(item) === code)) {
      setError(`${code} is already in the course filter.`)
      return
    }
    setCourseCodes((current) => [...current, code])
    setCourseInput('')
    setError('')
  }

  const toggleCourseCode = (code: string) => {
    setCourseCodes((current) => current.some((item) => normalizedCode(item) === normalizedCode(code))
      ? current.filter((item) => normalizedCode(item) !== normalizedCode(code))
      : [...current, code])
  }

  const clearFilters = () => {
    setCourseCodes([])
    setDayFilter('')
    setFromTime('')
    setToTime('')
    setLecturerFilter('')
  }

  const updatePreferences = async (updates: Partial<TimetablePreferences>) => {
    const next = { ...preferences, ...updates }
    setPreferences(next)
    try {
      await saveTimetablePreferences(next)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save appearance settings.')
    }
  }

  const removeDocument = async (document: TimetableDocument) => {
    try {
      await deleteTimetableDocument(document.id)
      const next = documents.filter((item) => item.id !== document.id)
      setDocuments(next)
      if (selectedDocumentId === document.id) {
        const replacement = next[0]
        setSelectedDocumentId(replacement?.id ?? '')
        setSessions(replacement?.sessions ?? [])
        setVenueReviews(replacement?.venueReviews ?? [])
        setTitle(replacement?.title ?? '')
        setSemester(replacement?.semester ?? '')
        setEditing(false)
      }
      setMessage(`Removed "${document.title}" from saved timetables. Original file remains in Files Manager.`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not remove the saved timetable.')
    }
  }

  const makePdf = async () => {
    if (!filteredSessions.length) {
      setError('There are no timetable sessions to export.')
      return
    }
    const pdf = new jsPDF({ orientation: preferences.orientation, unit: 'mm', format: 'a4' })
    const width = pdf.internal.pageSize.getWidth()
    const height = pdf.internal.pageSize.getHeight()
    const margin = preferences.orientation === 'landscape' ? 14 : 12
    const contentWidth = width - margin * 2
    const proportions = preferences.orientation === 'landscape' ? [.12, .13, .17, .22, .18, .18] : [.13, .13, .17, .22, .18, .17]
    const columnWidths = proportions.map((proportion) => contentWidth * proportion)
    const columnStarts = columnWidths.reduce<number[]>((positions, columnWidth) => [...positions, (positions.at(-1) ?? margin) + columnWidth], [margin])
    const tableHeaderHeight = 8
    const bottomMargin = 15
    const heading = title.trim() || selectedDocument?.title || 'Timetable'
    const pageHeader = () => {
      pdf.setFillColor(29, 48, 77)
      pdf.rect(0, 0, width, 34, 'F')
      pdf.setFillColor(79, 131, 204)
      pdf.rect(0, 34, width, 1.5, 'F')
      pdf.setTextColor(177, 205, 239)
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(8)
      pdf.text('MY LOCAL VAULT  /  TIMETABLE', margin, 9)
      pdf.setTextColor(255, 255, 255)
      pdf.setFontSize(17)
      pdf.text('WEEKLY TIMETABLE', margin, 18)
      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(10)
      pdf.text(heading, margin, 25, { maxWidth: contentWidth })
      pdf.setTextColor(214, 225, 240)
      pdf.setFontSize(8)
      pdf.text([semester.trim(), selectedDocument?.fileName ?? ''].filter(Boolean).join('  ·  '), margin, 30, { maxWidth: contentWidth })
    }
    const drawTableHeader = (top: number) => {
      pdf.setFillColor(232, 238, 247)
      pdf.roundedRect(margin, top, contentWidth, tableHeaderHeight, 1.5, 1.5, 'F')
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(8)
      pdf.setTextColor(54, 72, 98)
      ;['TIME', 'DATE', 'COURSE CODE', 'COURSE', 'VENUE', 'LECTURER'].forEach((label, index) => {
        pdf.text(label, columnStarts[index] + 2, top + 5.3)
      })
      return top + tableHeaderHeight
    }
    const drawDayHeading = (day: string, count: number, continued = false) => {
      pdf.setFillColor(235, 242, 251)
      pdf.roundedRect(margin, y, contentWidth, 7, 1, 1, 'F')
      pdf.setFillColor(79, 131, 204)
      pdf.roundedRect(margin, y, 1.5, 7, .7, .7, 'F')
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(9)
      pdf.setTextColor(29, 48, 77)
      pdf.text(`${day.toUpperCase()}${continued ? ' · CONTINUED' : ''}`, margin + 2, y + 4.8)
      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(7.5)
      pdf.setTextColor(103, 119, 140)
      pdf.text(`${count} ${count === 1 ? 'class' : 'classes'}`, width - margin - 2, y + 4.8, { align: 'right' })
      y += 9
      y = drawTableHeader(y)
    }
    const startPage = () => {
      pageHeader()
      y = 39
    }
    let y = 0
    startPage()
    const filterSummary = [
      `Courses: ${courseCodes.length ? courseCodes.join(', ') : 'All'}`,
      `Day: ${dayFilter || 'All'}`,
      fromTime || toTime ? `Time: ${fromTime || 'Any'}–${toTime || 'Any'}` : '',
      lecturerFilter ? `Lecturer: ${lecturerFilter}` : '',
    ].filter(Boolean).join('   ·   ')
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(7.5)
    const summaryLines = pdf.splitTextToSize(filterSummary, contentWidth)
    const summaryHeight = summaryLines.length * 3.5 + 5
    pdf.setFillColor(245, 248, 252)
    pdf.roundedRect(margin, y, contentWidth, summaryHeight, 1.5, 1.5, 'F')
    pdf.setTextColor(76, 91, 112)
    pdf.text(summaryLines, margin + 2, y + 4)
    y += summaryHeight + 5
    let lastDay = ''
    for (const session of filteredSessions) {
      if (session.day !== lastDay) {
        if (y + 18 > height - bottomMargin) {
          pdf.addPage()
          startPage()
        }
        y += 2
        const dayCount = filteredSessions.filter((item) => item.day === session.day).length
        drawDayHeading(session.day, dayCount)
        lastDay = session.day
      }
      const cells = [
        session.startTime && session.endTime ? `${session.startTime}–${session.endTime}` : '—',
        session.date ? formatSessionDate(session.date) : '—',
        session.courseCode || '—',
        session.courseName || '—',
        session.venue || '—',
        session.lecturer || '—',
      ]
      const wrapped = cells.map((cell, index) => pdf.splitTextToSize(cell, columnWidths[index] - 5))
      const lineCount = Math.max(1, ...wrapped.map((lines) => lines.length))
      const lineHeight = preferences.fontSize * .42
      const rowHeight = Math.max(9, lineCount * lineHeight + 4)
      if (y + rowHeight > height - bottomMargin) {
        pdf.addPage()
        startPage()
        drawDayHeading(session.day, filteredSessions.filter((item) => item.day === session.day).length, true)
      }
      const color = courseColor(session.courseCode, preferences)
      const [red, green, blue] = color.match(/[a-f\d]{2}/gi)?.map((value) => Number.parseInt(value, 16)) ?? [240, 240, 240]
      pdf.setFillColor(red, green, blue)
      pdf.roundedRect(margin, y, contentWidth, rowHeight, 1, 1, 'F')
      const foreground = courseForeground(session.courseCode, preferences)
      const [textRed, textGreen, textBlue] = foreground.match(/[a-f\d]{2}/gi)?.map((value) => Number.parseInt(value, 16)) ?? [23, 36, 59]
      wrapped.forEach((lines, index) => {
        pdf.setFont('helvetica', index === 1 ? 'bold' : 'normal')
        pdf.setFontSize(preferences.fontSize)
        pdf.setTextColor(textRed, textGreen, textBlue)
        pdf.text(lines, columnStarts[index] + 2, y + 3.5 + lineHeight * .65)
      })
      pdf.setDrawColor(Math.max(0, red - 18), Math.max(0, green - 18), Math.max(0, blue - 18))
      for (let index = 1; index < columnStarts.length - 1; index += 1) {
        pdf.line(columnStarts[index], y + 1.5, columnStarts[index], y + rowHeight - 1.5)
      }
      y += rowHeight + 1
    }
    const pageCount = pdf.getNumberOfPages()
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      pdf.setPage(pageNumber)
      pdf.setDrawColor(224, 230, 238)
      pdf.line(margin, height - 10, width - margin, height - 10)
      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(8)
      pdf.setTextColor(113, 126, 145)
      pdf.text('Generated offline with My Local Vault', margin, height - 5)
      pdf.text(`Page ${pageNumber} of ${pageCount}`, width - margin, height - 5, { align: 'right' })
    }
    if (isDesktopVault()) {
      const path = await saveDialog({
        defaultPath: `${heading.replace(/[/\\?%*:|"<>]/g, '-')}.pdf`,
        filters: [{ name: 'PDF document', extensions: ['pdf'] }],
      })
      if (!path) return
      await writeFile(path, new Uint8Array(pdf.output('arraybuffer')))
      setMessage('Filtered timetable exported as PDF.')
    } else {
      pdf.save(`${heading.replace(/[/\\?%*:|"<>]/g, '-')}.pdf`)
      setMessage('Filtered timetable exported as PDF.')
    }
    setError('')
  }

  if (loading) return <div className="timetable-loading">Loading saved timetables...</div>

  const renderSessionEditor = (session: TimetableSession) => <div className="timetable-edit-row" key={session.id}>
    <select aria-label="Session day" value={session.day} onChange={(event) => updateSession(session.id, { day: event.target.value as TimetableDay })}>{timetableDays.map((day) => <option key={day}>{day}</option>)}</select>
    <input aria-label="Session date" type="date" value={session.date ?? ''} onChange={(event) => {
      const date = event.target.value
      const day = date ? dayFromTimetableText(date) : undefined
      updateSession(session.id, day ? { date, day } : { date })
    }} />
    <input aria-label="Start time" type="time" value={session.startTime} onChange={(event) => updateSession(session.id, { startTime: event.target.value })} />
    <input aria-label="End time" type="time" value={session.endTime} onChange={(event) => updateSession(session.id, { endTime: event.target.value })} />
    <input aria-label="Course code" value={session.courseCode} placeholder="Course code" onChange={(event) => updateSession(session.id, { courseCode: event.target.value })} />
    <input aria-label="Course name" value={session.courseName} placeholder="Course name" onChange={(event) => updateSession(session.id, { courseName: event.target.value })} />
    <input aria-label="Venue" value={session.venue} placeholder="Venue" onChange={(event) => updateSession(session.id, { venue: event.target.value })} />
    <input aria-label="Lecturer" value={session.lecturer} placeholder="Lecturer" onChange={(event) => updateSession(session.id, { lecturer: event.target.value })} />
    <button className="timetable-icon-button danger" aria-label="Remove session" onClick={() => setSessions((current) => current.filter((item) => item.id !== session.id))}><FontAwesomeIcon icon={faXmark} /></button>
  </div>

  return <div className={`timetable-organizer theme-${preferences.theme}`}>
    <section className="timetable-upload panel">
      <div className="timetable-section-heading"><span className="timetable-heading-icon"><FontAwesomeIcon icon={faFileArrowUp} /></span><div><h2>Import a timetable</h2><p>Extract course sessions locally. Your original file is kept unchanged.</p></div></div>
      <div className="timetable-upload-controls">
        <label className="secondary-button timetable-upload-button"><FontAwesomeIcon icon={faFileArrowUp} /> Choose DOCX, PDF or XLSX<input type="file" accept=".docx,.pdf,.xlsx" disabled={busy} onChange={(event) => { void uploadDocument(event.target.files?.[0]); event.currentTarget.value = '' }} /></label>
        <span>Offline processing · up to 25 MB · PDF up to 30 pages</span>
      </div>
      {progress && <p className="timetable-progress" role="status">{progress}</p>}
      {documents.length > 0 && <div className="timetable-saved-docs">
        <div className="timetable-saved-heading"><strong>Saved timetables</strong><span>{documents.length} on this device</span></div>
        <div className="timetable-saved-list">
          {documents.map((document) => <article className={selectedDocumentId === document.id ? 'selected' : ''} key={document.id}>
            <button className="timetable-saved-open" onClick={() => selectDocument(document)}>
              <FontAwesomeIcon icon={faCalendarDays} />
              <span><strong>{document.title}</strong><small>{document.fileName} · {document.sessions.length} sessions</small></span>
            </button>
            <button className="timetable-icon-button danger" aria-label={`Remove saved timetable ${document.title}`} onClick={() => void removeDocument(document)} title="Remove saved timetable; keep original file"><FontAwesomeIcon icon={faTrash} /></button>
          </article>)}
        </div>
      </div>}
      {error && <div className="timetable-message error" role="alert"><FontAwesomeIcon icon={faTriangleExclamation} />{error}</div>}
      {warning && <div className="timetable-message warning" role="status"><FontAwesomeIcon icon={faTriangleExclamation} />{warning}</div>}
      {message && <div className="timetable-message success" role="status"><FontAwesomeIcon icon={faCheck} />{message}</div>}
    </section>

    {selectedDocument && <>
      <section className="timetable-document-meta panel">
        <label>Timetable title<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Timetable title" /></label>
        <label>Semester / academic year<input value={semester} onChange={(event) => setSemester(event.target.value)} placeholder="Optional; enter only if known" /></label>
        <div className="timetable-document-source"><FontAwesomeIcon icon={faLayerGroup} /><span><strong>{selectedDocument.fileName}</strong><small>Original source kept in Files Manager · {sessions.length} sessions</small></span></div>
        <div className="timetable-meta-actions"><span className="timetable-save-hint">Save changes on this device.</span><button className="secondary-button" disabled={busy} onClick={() => setEditing((current) => !current)}><FontAwesomeIcon icon={faPen} /> {editing ? 'Stop editing' : 'Correct sessions'}</button>{!editing && <button className="primary-button" disabled={busy} onClick={() => void saveTimetable()}><FontAwesomeIcon icon={faFloppyDisk} /> {busy ? 'Saving...' : 'Save changes'}</button>}</div>
      </section>

      <section className="timetable-filters panel">
        <div className="timetable-section-heading"><span className="timetable-heading-icon"><FontAwesomeIcon icon={faLayerGroup} /></span><div><h2>Course code filters</h2><p>Matches are exact after normalizing spaces and letter case.</p></div></div>
        <form className="timetable-code-entry" onSubmit={(event) => { event.preventDefault(); addCourseCode() }}><input value={courseInput} onChange={(event) => setCourseInput(event.target.value)} placeholder="Enter a course code, e.g. CS 101" list="timetable-course-codes" /><datalist id="timetable-course-codes">{courseCodesInDocument.map((code) => <option key={code} value={code} />)}</datalist><button className="secondary-button" type="submit" disabled={!courseInput.trim()}><FontAwesomeIcon icon={faPlus} /> Add code</button></form>
        {courseCodesInDocument.length > 0 && <div className="timetable-available-courses"><div><strong>Available courses</strong><span>{courseCodesInDocument.length} course codes · select to filter</span></div><div className="timetable-course-list">{courseCodesInDocument.map((code) => <button key={code} type="button" className={courseCodes.some((item) => normalizedCode(item) === normalizedCode(code)) ? 'selected' : ''} aria-pressed={courseCodes.some((item) => normalizedCode(item) === normalizedCode(code))} onClick={() => toggleCourseCode(code)}>{code}</button>)}</div></div>}
        <div className="timetable-chip-row">{courseCodes.map((code) => <span className="timetable-chip" key={code}>{code}<button onClick={() => setCourseCodes((current) => current.filter((item) => item !== code))} aria-label={`Remove ${code}`}><FontAwesomeIcon icon={faXmark} /></button></span>)}{!courseCodes.length && <span className="timetable-filter-hint">No course codes selected; showing every session.</span>}</div>
        <div className="timetable-additional-filters">
          <label>Day<select value={dayFilter} onChange={(event) => setDayFilter(event.target.value)}><option value="">All available days</option>{availableDays.map((day) => <option key={day}>{day}</option>)}</select></label>
          <label>From<input type="time" value={fromTime} onChange={(event) => setFromTime(event.target.value)} /></label>
          <label>To<input type="time" value={toTime} onChange={(event) => setToTime(event.target.value)} /></label>
          <label>Lecturer<select value={lecturerFilter} onChange={(event) => setLecturerFilter(event.target.value)}><option value="">All lecturers</option>{availableLecturers.map((lecturer) => <option key={lecturer}>{lecturer}</option>)}</select></label>
          <button className="text-button" onClick={clearFilters}>Clear filters</button>
        </div>
      </section>

      <section className="timetable-appearance panel">
        <div className="timetable-section-heading"><span className="timetable-heading-icon"><FontAwesomeIcon icon={faCalendarDays} /></span><div><h2>Timetable appearance</h2><p>Saved locally and applied to the preview and PDF.</p></div></div>
        <div className="timetable-appearance-controls"><label>Color theme<select value={preferences.theme} onChange={(event) => void updatePreferences({ theme: event.target.value as TimetablePreferences['theme'] })}><option value="blue-green">Blue & Green</option><option value="blue-orange">Blue & Orange</option><option value="purple">Purple</option><option value="neutral">Neutral / Professional</option></select></label><label>Font size<select value={preferences.fontSize} onChange={(event) => void updatePreferences({ fontSize: Number(event.target.value) })}><option value={11}>Small</option><option value={13}>Medium</option><option value={15}>Large</option><option value={17}>Extra large</option></select></label><label>Page orientation<select value={preferences.orientation} onChange={(event) => void updatePreferences({ orientation: event.target.value as TimetablePreferences['orientation'] })}><option value="landscape">Landscape</option><option value="portrait">Portrait</option></select></label></div>
        {courseCodesInDocument.length > 0 && <div className="timetable-course-colors"><strong>Course colors</strong>{courseCodesInDocument.map((code) => <label key={code}><span className="timetable-color-swatch" style={{ background: courseColor(code, preferences) }} />{code}<input type="color" aria-label={`Color for ${code}`} value={courseColor(code, preferences)} onChange={(event) => void updatePreferences({ courseColors: { ...preferences.courseColors, [normalizedCode(code)]: event.target.value } })} /></label>)}</div>}
      </section>
    </>}

    <section className="timetable-venues panel">
        <div className="timetable-section-heading"><span className="timetable-heading-icon"><FontAwesomeIcon icon={faBook} /></span><div><h2>Venue Dictionary</h2><p>Reusable local venue names, aliases, and optional capacities. No venue list is assumed for your institution.</p></div><button className="secondary-button timetable-compact-button" onClick={() => setShowVenueTools((current) => !current)}>{showVenueTools ? 'Hide dictionary' : `${venues.length} venues · Manage`}</button></div>
        {showVenueTools && <>
          <div className="timetable-venue-form">
            <label>Canonical venue<input value={venueNameInput} onChange={(event) => setVenueNameInput(event.target.value)} placeholder="e.g. COL-1" /></label>
            <label>Aliases<input value={venueAliasesInput} onChange={(event) => setVenueAliasesInput(event.target.value)} placeholder="COL 1, COL1" /></label>
            <label>Capacity (optional)<input type="number" min="1" step="1" value={venueCapacityInput} onChange={(event) => setVenueCapacityInput(event.target.value)} placeholder="Leave blank if unknown" /></label>
            <label>Description (optional)<input value={venueDescriptionInput} onChange={(event) => setVenueDescriptionInput(event.target.value)} placeholder="Optional notes" /></label>
            <div className="timetable-venue-form-actions">
              <button className="primary-button" onClick={() => void saveVenue()}><FontAwesomeIcon icon={faCheck} /> {editingVenueId ? 'Update venue' : 'Add venue'}</button>
              {editingVenueId && <button className="secondary-button" onClick={() => { setEditingVenueId(''); setVenueNameInput(''); setVenueAliasesInput(''); setVenueCapacityInput(''); setVenueDescriptionInput('') }}>Cancel edit</button>}
              <label className="secondary-button timetable-upload-button"><FontAwesomeIcon icon={faFileArrowUp} /> Import JSON/CSV<input type="file" accept=".json,.csv" onChange={(event) => { void importVenueDictionary(event.target.files?.[0]); event.currentTarget.value = '' }} /></label>
              <button className="secondary-button" onClick={exportVenueDictionary} disabled={!venues.length}><FontAwesomeIcon icon={faDownload} /> Export JSON</button>
            </div>
          </div>
          <label className="timetable-venue-search">Search venues<input value={venueSearch} onChange={(event) => setVenueSearch(event.target.value)} placeholder="Search canonical name or alias" /></label>
          <div className="timetable-venue-list">
            {venues.filter((venue) => `${venue.canonicalName} ${venue.aliases.join(' ')} ${venue.description}`.toLowerCase().includes(venueSearch.toLowerCase())).map((venue) => <article key={venue.id}>
              <span><strong>{venue.canonicalName}</strong><small>{venue.aliases.join(', ') || 'No aliases'} · {venue.capacity === null ? 'Capacity not specified' : `${venue.capacity} capacity`}</small></span>
              <button className="timetable-icon-button" aria-label={`Edit ${venue.canonicalName}`} onClick={() => editVenue(venue)}><FontAwesomeIcon icon={faPen} /></button>
              <button className="timetable-icon-button danger" aria-label={`Delete ${venue.canonicalName}`} onClick={() => setPendingDeleteVenueId((current) => current === venue.id ? '' : venue.id)}><FontAwesomeIcon icon={faTrash} /></button>
              {pendingDeleteVenueId === venue.id && <div className="timetable-venue-delete-confirm" role="alertdialog" aria-labelledby={`delete-venue-title-${venue.id}`} aria-describedby={`delete-venue-description-${venue.id}`}>
                <strong id={`delete-venue-title-${venue.id}`}>Remove {venue.canonicalName}?</strong>
                <p id={`delete-venue-description-${venue.id}`}>Existing timetable text will be kept and marked unrecognized.</p>
                <div><button className="secondary-button" onClick={() => setPendingDeleteVenueId('')}>Cancel</button><button className="danger-button" onClick={() => void removeVenue(venue)}><FontAwesomeIcon icon={faTrash} /> Remove venue</button></div>
              </div>}
            </article>)}
            {venues.length === 0 && <p className="timetable-review-empty">No dictionary entries yet. Add venues from the extracted candidates below or import a JSON/CSV list.</p>}
          </div>
        </>}
    </section>

    {selectedDocument && <>
      <section className="timetable-review panel">
        <div className="timetable-section-heading"><span className="timetable-heading-icon"><FontAwesomeIcon icon={faEye} /></span><div><h2>Venue Extraction Review</h2><p>Check source cells before treating a venue-to-course association as confirmed.</p></div><button className="secondary-button timetable-compact-button" onClick={() => setShowVenueReview((current) => !current)}>{showVenueReview ? 'Hide review' : `Review venues · ${sessions.filter(needsVenueReview).length + venueReviews.filter((review) => review.status !== 'Confirmed').length}`}</button></div>
        {showVenueReview && <><div className="timetable-review-summary"><span><strong>{sessions.length}</strong> sessions</span><span><strong>{new Set([...sessions.flatMap((session) => session.venueCandidates ?? []), ...venueReviews.flatMap((review) => review.candidates)].map((candidate) => canonicalVenueKey(candidate.canonicalName))).size}</strong> venue names</span><span><strong>{sessions.filter((session) => (session.venueCandidates?.length ?? 0) > 0 && (session.venueStatus === 'Confirmed' || session.venueStatus === 'Manually Added')).length + venueReviews.filter((review) => review.status === 'Confirmed').length}</strong> verified</span><span><strong>{sessions.filter(needsVenueReview).length + venueReviews.filter((review) => review.status !== 'Confirmed').length}</strong> need review</span><span><strong>{new Set([...sessions.flatMap((session) => session.venueCandidates ?? []), ...venueReviews.flatMap((review) => review.candidates)].filter((candidate) => !candidate.recognized).map((candidate) => canonicalVenueKey(candidate.canonicalName))).size}</strong> unrecognized names</span></div>
        <div className="timetable-review-list">
          {sessions.filter(needsVenueReview).map((session) => <article className="timetable-review-card" key={session.id}>
            <div className="timetable-review-card-heading"><strong>{session.day}{session.date ? ` · ${session.date}` : ''} · {session.startTime}–{session.endTime} · {session.courseCode || 'Course not assigned'}</strong><span className={`timetable-venue-status ${session.venueStatus?.toLowerCase().replace(/\s+/g, '-') ?? 'needs-review'}`}>{session.venueStatus ?? 'Needs Review'}</span></div>
            <div className="timetable-review-candidates">{(session.venueCandidates ?? []).length ? (session.venueCandidates ?? []).map((candidate) => <span className={`timetable-venue-candidate ${candidate.recognized ? 'recognized' : 'unrecognized'}`} key={candidate.canonicalName}>{candidate.canonicalName}<small>{candidate.recognized ? 'dictionary match' : 'unknown name'}</small><button aria-label={`Remove ${candidate.canonicalName} from ${session.courseCode}`} onClick={() => removeSessionVenueCandidate(session, candidate.canonicalName)}><FontAwesomeIcon icon={faXmark} /></button>{!candidate.recognized && <button onClick={() => addReviewCandidateToDictionary(candidate.canonicalName)}>Add to dictionary</button>}</span>) : <span className="timetable-review-empty">No venue was extracted for this session.</span>}</div>
            <div className="timetable-review-actions"><input aria-label={`Add venue to ${session.courseCode}`} value={venueInput[session.id] ?? ''} onChange={(event) => setVenueInput((current) => ({ ...current, [session.id]: event.target.value }))} placeholder="Add/correct venue" /><button className="secondary-button" onClick={() => addSessionVenue(session)} disabled={!venueInput[session.id]?.trim()}><FontAwesomeIcon icon={faPlus} /> Add venue</button><button className="secondary-button" onClick={() => confirmSessionVenue(session)} disabled={!session.venueCandidates?.length || session.venueCandidates.some((candidate) => !candidate.recognized)}>Confirm association</button><button className="text-button" onClick={() => confirmSessionVenue(session, true)}>Mark manually verified</button><details><summary>Review source</summary><small>{session.sourceReference || 'Source reference unavailable'}</small><pre>{session.sourceText || 'Original cell text unavailable.'}</pre></details></div>
          </article>)}
          {venueReviews.filter((review) => review.status !== 'Confirmed').map((review) => <article className="timetable-review-card ambiguous" key={review.id}>
            <div className="timetable-review-card-heading"><strong>{review.day}{review.date ? ` · ${review.date}` : ''} · {review.startTime}–{review.endTime} · {review.courseCodes.join(', ') || 'No course in source cell'}</strong><span className="timetable-venue-status needs-review">Needs Review</span></div>
            <p className="timetable-review-warning">The source cell contains venue text without a clear course mapping. No course association has been assumed.</p>
            <div className="timetable-review-candidates">{review.candidates.map((candidate) => <span className={`timetable-venue-candidate ${candidate.recognized ? 'recognized' : 'unrecognized'}`} key={candidate.canonicalName}>{candidate.canonicalName}<small>{candidate.recognized ? 'dictionary match' : 'unknown name'}</small>{!candidate.recognized && <button onClick={() => addReviewCandidateToDictionary(candidate.canonicalName)}>Add to dictionary</button>}</span>)}</div>
            {review.courseCodes.length > 1 && <label className="timetable-review-assignment">Associate this venue list with one course<select value={review.courseCodes.length === 1 ? review.courseCodes[0] : ''} onChange={(event) => { if (event.target.value) assignReviewVenue(review, event.target.value) }}><option value="">Choose only after checking source</option>{review.courseCodes.map((code) => <option key={code}>{code}</option>)}</select></label>}
            <div className="timetable-review-actions">
              {review.courseCodes.length === 0 && <><input aria-label="Course code for venue-only source cell" value={reviewCourseInput[review.id] ?? ''} onChange={(event) => setReviewCourseInput((current) => ({ ...current, [review.id]: event.target.value }))} placeholder="Enter course code to assign" /><button className="secondary-button" disabled={!reviewCourseInput[review.id]?.trim()} onClick={() => addReviewSession(review, reviewCourseInput[review.id] ?? '')}><FontAwesomeIcon icon={faPlus} /> Add session</button></>}
              <button className="secondary-button" disabled={review.courseCodes.length > 1 || review.candidates.some((candidate) => !candidate.recognized)} onClick={() => markReviewConfirmed(review)}>Confirm source cell</button>
              <button className="text-button" disabled={review.courseCodes.length > 1} onClick={() => markReviewConfirmed(review, true)}>Mark manually verified</button>
              <details><summary>Review source cell</summary><small>{review.sourceReference}</small><pre>{review.sourceText}</pre></details>
            </div>
          </article>)}
          {!sessions.some(needsVenueReview) && !venueReviews.some((review) => review.status !== 'Confirmed') && <p className="timetable-review-empty">All extracted venue associations have been reviewed.</p>}
        </div>
        </>}
      </section>

      {editing && <section className="timetable-corrections panel">
        {sessions.length === 0 && sourceRows.length > 0 && <div className="timetable-column-mapping">
          <div className="timetable-section-heading"><span className="timetable-heading-icon"><FontAwesomeIcon icon={faLayerGroup} /></span><div><h2>Map document columns</h2><p>No sessions were recognized automatically. Select source columns to interpret; no values are invented.</p></div></div>
          <div className="timetable-mapping-fields">{(['day', 'date', 'startTime', 'endTime', 'courseCode', 'courseName', 'venue', 'lecturer'] as const).map((field) => <label key={field}>{field === 'startTime' ? 'Start time' : field === 'endTime' ? 'End time' : field === 'courseCode' ? 'Course code' : field === 'courseName' ? 'Course name' : field[0].toUpperCase() + field.slice(1)}<select value={columnMapping[field] ?? ''} onChange={(event) => setColumnMapping((current) => ({ ...current, [field]: event.target.value === '' ? undefined : Number(event.target.value) }))}><option value="">Not present</option>{Array.from({ length: Math.max(...sourceRows.map((row) => row.length)) }, (_, index) => <option key={index} value={index}>{timetableColumnName(index, sourceRows[0] ?? [])}</option>)}</select></label>)}</div>
          <div className="timetable-source-preview"><strong>Extracted source rows (first 5)</strong>{sourceRows.slice(0, 5).map((row, index) => <p key={index}>{row.map((cell, cellIndex) => <span key={cellIndex}><b>{timetableColumnName(cellIndex, sourceRows[0] ?? [])}:</b> {cell || '—'}</span>)}</p>)}</div>
          <button className="secondary-button" onClick={applyColumnMapping}>Apply column mapping</button>
        </div>}
        <div className="timetable-section-heading"><span className="timetable-heading-icon"><FontAwesomeIcon icon={faPen} /></span><div><h2>Review and correct extracted sessions</h2><p>Only source document values or manual corrections are kept.</p></div></div>
        <div className="timetable-editor-head"><span>Day</span><span>Date</span><span>Start</span><span>End</span><span>Course code</span><span>Course name</span><span>Venue</span><span>Lecturer</span><span /></div>
        {sessions.map(renderSessionEditor)}
        <div className="timetable-correction-actions"><button className="secondary-button" onClick={() => setSessions((current) => [...current, blankSession()])}><FontAwesomeIcon icon={faPlus} /> Add session</button><button className="primary-button" disabled={busy} onClick={() => void saveTimetable()}><FontAwesomeIcon icon={faFloppyDisk} /> {busy ? 'Saving...' : 'Save corrections'}</button></div>
      </section>}

      <section className="timetable-preview panel" style={{ '--timetable-font-size': `${preferences.fontSize}px` } as CSSProperties}>
        <div className="timetable-preview-heading"><div><p className="eyebrow">FILTERED WEEKLY VIEW</p><h2>{title || 'Weekly timetable'}</h2><p>{semester || 'Semester not specified'} · {filteredSessions.length} of {sessions.length} sessions</p></div><div className="timetable-export-actions"><button className="secondary-button" disabled={!filteredSessions.length || busy} onClick={() => { setFilteredSaveName(`${title || selectedDocument?.title || 'Timetable'} — Filtered`); setShowFilteredSaveDialog(true); setError('') }}><FontAwesomeIcon icon={faFloppyDisk} /> Save filtered</button><button className="secondary-button" disabled={!filteredSessions.length} onClick={() => void makePdf()}><FontAwesomeIcon icon={faFilePdf} /> Export PDF</button><button className="secondary-button" disabled={!filteredSessions.length} onClick={() => window.print()}><FontAwesomeIcon icon={faPrint} /> Print</button></div></div>
        {conflicts.length > 0 && <div className="timetable-conflict" role="status"><FontAwesomeIcon icon={faTriangleExclamation} /><span><strong>{conflicts.length} possible clash{conflicts.length === 1 ? '' : 'es'} among selected courses</strong><small>Parallel exams across the full schedule are normal; only overlaps between different selected course codes are checked.</small>{conflicts.map(([left, right]) => <small key={`${left.id}-${right.id}`}>{left.day}: {left.courseCode} ({left.startTime}-{left.endTime}) overlaps {right.courseCode} ({right.startTime}-{right.endTime})</small>)}</span></div>}
        {filteredSessions.length ? <div className="timetable-week-grid">{availableDays.filter((day) => filteredSessions.some((session) => session.day === day)).map((day) => <section className="timetable-day-column" key={day}><h3>{day}</h3>{filteredSessions.filter((session) => session.day === day).map((session) => <article className="timetable-session-card" key={session.id} style={{ background: courseColor(session.courseCode, preferences), color: courseForeground(session.courseCode, preferences) }}><strong>{session.courseCode || session.courseName || 'Incomplete session'}</strong>{session.date && <small>{formatSessionDate(session.date)}</small>}{(session.startTime || session.endTime) && <span><FontAwesomeIcon icon={faClock} /> {session.startTime || '—'}–{session.endTime || '—'}</span>}{session.courseName && session.courseCode && <span>{session.courseName}</span>}{session.venue && <small>{session.venue}</small>}{session.lecturer && <small>{session.lecturer}</small>}</article>)}</section>)}</div> : <div className="timetable-empty"><FontAwesomeIcon icon={faCalendarDays} /><strong>{sessions.length ? 'No sessions match these filters' : 'No timetable sessions yet'}</strong><span>{sessions.length ? 'Try removing a filter or selecting another course code.' : 'Import a timetable document, or add sessions manually.'}</span>{sessions.length === 0 && <button className="secondary-button" onClick={() => setEditing(true)}><FontAwesomeIcon icon={faPlus} /> Add sessions</button>}</div>}
      </section>
    </>}
    {showFilteredSaveDialog && <div className="modal-backdrop" role="presentation" onClick={() => {
      if (!busy) setShowFilteredSaveDialog(false)
    }}>
      <form className="record-modal panel" role="dialog" aria-modal="true" aria-labelledby="filtered-save-title" aria-describedby="filtered-save-description" onClick={(event) => event.stopPropagation()} onSubmit={(event) => {
        event.preventDefault()
        void saveFilteredTimetable()
      }}>
        <div className="modal-heading">
          <div><h2 id="filtered-save-title">Save filtered timetable</h2><p id="filtered-save-description">Save the {filteredSessions.length} sessions currently shown as a separate timetable. The original stays unchanged.</p></div>
          <button type="button" aria-label="Close dialog" disabled={busy} onClick={() => setShowFilteredSaveDialog(false)}><FontAwesomeIcon icon={faXmark} /></button>
        </div>
        <label>Timetable name<input autoFocus value={filteredSaveName} onChange={(event) => setFilteredSaveName(event.target.value)} placeholder="e.g. Selected courses — Semester 1" /></label>
        <div className="modal-actions">
          <button className="secondary-button" type="button" disabled={busy} onClick={() => setShowFilteredSaveDialog(false)}>Cancel</button>
          <button className="primary-button" type="submit" disabled={busy || !filteredSaveName.trim()}><FontAwesomeIcon icon={faFloppyDisk} /> {busy ? 'Saving...' : 'Save filtered timetable'}</button>
        </div>
      </form>
    </div>}
  </div>
}
