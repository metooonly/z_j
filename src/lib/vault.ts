import { isTauri } from '@tauri-apps/api/core'
import { BaseDirectory } from '@tauri-apps/api/path'
import { exists, mkdir, readFile, remove, writeFile } from '@tauri-apps/plugin-fs'
import Database from '@tauri-apps/plugin-sql'

export type FieldKind =
  | 'Short text'
  | 'Long text'
  | 'Number'
  | 'Date'
  | 'Email'
  | 'Phone'
  | 'Dropdown'
  | 'Radio'
  | 'Checkboxes'
  | 'File upload'

export type FormField = {
  id: string
  label: string
  kind: FieldKind
  required: boolean
}

export type VaultForm = {
  id: string
  title: string
  category: string
  description: string
  fields: FormField[]
  records: number
  updated: string
  color: string
}

export type VaultRecord = {
  id: string
  name: string
  form: string
  formId: string
  date: string
  createdAt?: string
  status: 'Complete' | 'Draft'
  values: Record<string, string>
}

export type VaultFile = {
  id: string
  name: string
  type: string
  folder: string
  size: string
  sizeBytes: number
  updated: string
  updatedAt: number
  storedPath: string
}

export type OnlineCollection = {
  id: string
  name: string
  formId: string | null
  status: 'Draft' | 'Active' | 'Closed'
  submissions: number
  updated: string
  color: string
}

export type VaultSettings = {
  language: string
  dateFormat: string
  startupPage: string
  notifications: boolean
  automaticBackups: boolean
  darkMode: boolean
  storageFolder: string
}

export type VaultActivity = {
  id: number
  action: string
  detail: string
  createdAt: string
}

export type VaultState = {
  forms: VaultForm[]
  records: VaultRecord[]
  files: VaultFile[]
  collections: OnlineCollection[]
  settings: VaultSettings
  activities: VaultActivity[]
}

export const timetableDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const
export type TimetableDay = typeof timetableDays[number]

export type TimetableSession = {
  id: string
  day: TimetableDay
  date?: string
  startTime: string
  endTime: string
  courseCode: string
  courseName: string
  venue: string
  lecturer: string
  venueStatus?: VenueExtractionStatus
  venueCandidates?: VenueCandidate[]
  sourceReference?: string
  sourceText?: string
}

export type VenueExtractionStatus = 'Confirmed' | 'Needs Review' | 'Unrecognized' | 'Manually Added'

export type VenueCandidate = {
  canonicalName: string
  sourceText: string
  recognized: boolean
}

export type VenueDictionaryEntry = {
  id: string
  canonicalName: string
  aliases: string[]
  capacity: number | null
  description: string
  active: boolean
}

export type TimetableVenueReview = {
  id: string
  day: TimetableDay
  date: string
  startTime: string
  endTime: string
  courseCodes: string[]
  candidates: VenueCandidate[]
  sourceReference: string
  sourceText: string
  status: 'Needs Review' | 'Confirmed' | 'Unrecognized'
}

export type TimetableDocument = {
  id: string
  fileId: string
  fileName: string
  title: string
  semester: string
  importedAt: string
  sessions: TimetableSession[]
  venueReviews?: TimetableVenueReview[]
}

export type TimetablePreferences = {
  theme: 'blue-green' | 'blue-orange' | 'purple' | 'neutral'
  fontSize: number
  orientation: 'landscape' | 'portrait'
  courseColors: Record<string, string>
}

export type TimetableState = {
  documents: TimetableDocument[]
  preferences: TimetablePreferences
  venues: VenueDictionaryEntry[]
}

export const defaultTimetablePreferences: TimetablePreferences = {
  theme: 'blue-green',
  fontSize: 13,
  orientation: 'landscape',
  courseColors: {},
}

export const defaultSettings: VaultSettings = {
  language: 'English',
  dateFormat: 'Nov 28, 2026',
  startupPage: 'Dashboard',
  notifications: true,
  automaticBackups: true,
  darkMode: false,
  storageFolder: 'Application data folder',
}

export async function initializeTimetables(): Promise<TimetableState> {
  if (!isTauri()) {
    return {
      documents: browserGet<TimetableDocument[]>('timetable-documents', []),
      preferences: { ...defaultTimetablePreferences, ...browserGet<Partial<TimetablePreferences>>('timetable-preferences', {}) },
      venues: browserGet<VenueDictionaryEntry[]>('timetable-venues', []),
    }
  }

  const db = await getDatabase()
  const [documents, sessions, reviews, preferences, venues] = await Promise.all([
    db.select<Array<{ id: string; file_id: string; file_name: string; title: string; semester: string; imported_at: string }>>(
      'SELECT * FROM timetable_documents ORDER BY imported_at DESC',
    ),
    db.select<Array<{ id: string; document_id: string; day: TimetableDay; date: string; start_time: string; end_time: string; course_code: string; course_name: string; venue: string; lecturer: string; venue_status: VenueExtractionStatus; venue_candidates_json: string; source_reference: string; source_text: string }>>(
      'SELECT * FROM timetable_sessions ORDER BY start_time',
    ),
    db.select<Array<{ id: string; document_id: string; day: TimetableDay; date: string; start_time: string; end_time: string; course_codes_json: string; candidates_json: string; source_reference: string; source_text: string; status: TimetableVenueReview['status'] }>>(
      'SELECT * FROM timetable_venue_reviews ORDER BY source_reference',
    ),
    db.select<Array<{ key: string; value: string }>>("SELECT key, value FROM settings WHERE key LIKE 'timetable:%'"),
    db.select<Array<{ id: string; canonical_name: string; aliases_json: string; capacity: number | null; description: string; is_active: number }>>(
      'SELECT * FROM venues ORDER BY canonical_name COLLATE NOCASE',
    ),
  ])
  const settings = Object.fromEntries(preferences.map(({ key, value }) => [key.slice('timetable:'.length), JSON.parse(value)])) as Partial<TimetablePreferences>
  const sessionsByDocument = new Map<string, TimetableSession[]>()
  for (const row of sessions) {
    const list = sessionsByDocument.get(row.document_id) ?? []
    list.push({
      id: row.id,
      day: row.day,
      date: row.date,
      startTime: row.start_time,
      endTime: row.end_time,
      courseCode: row.course_code,
      courseName: row.course_name,
      venue: row.venue,
      lecturer: row.lecturer,
      venueStatus: row.venue_status,
      venueCandidates: JSON.parse(row.venue_candidates_json) as VenueCandidate[],
      sourceReference: row.source_reference,
      sourceText: row.source_text,
    })
    sessionsByDocument.set(row.document_id, list)
  }
  const reviewsByDocument = new Map<string, TimetableVenueReview[]>()
  for (const row of reviews) {
    const list = reviewsByDocument.get(row.document_id) ?? []
    list.push({
      id: row.id,
      day: row.day,
      date: row.date,
      startTime: row.start_time,
      endTime: row.end_time,
      courseCodes: JSON.parse(row.course_codes_json) as string[],
      candidates: JSON.parse(row.candidates_json) as VenueCandidate[],
      sourceReference: row.source_reference,
      sourceText: row.source_text,
      status: row.status,
    })
    reviewsByDocument.set(row.document_id, list)
  }

  return {
    documents: documents.map((document) => ({
      id: document.id,
      fileId: document.file_id,
      fileName: document.file_name,
      title: document.title,
      semester: document.semester,
      importedAt: document.imported_at,
      sessions: sessionsByDocument.get(document.id) ?? [],
      venueReviews: reviewsByDocument.get(document.id) ?? [],
    })),
    preferences: { ...defaultTimetablePreferences, ...settings },
    venues: venues.map((venue) => ({
      id: venue.id,
      canonicalName: venue.canonical_name,
      aliases: JSON.parse(venue.aliases_json) as string[],
      capacity: venue.capacity,
      description: venue.description,
      active: venue.is_active === 1,
    })),
  }
}

export async function saveTimetableDocument(document: TimetableDocument): Promise<void> {
  if (!isTauri()) {
    const documents = browserGet<TimetableDocument[]>('timetable-documents', [])
    browserSet('timetable-documents', [document, ...documents.filter((item) => item.id !== document.id)])
    return
  }
  const db = await getDatabase()
  await db.execute(
    `INSERT INTO timetable_documents (id, file_id, file_name, title, semester) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT(id) DO UPDATE SET title=$4, semester=$5`,
    [document.id, document.fileId, document.fileName, document.title, document.semester],
  )
  await db.execute('DELETE FROM timetable_sessions WHERE document_id = $1', [document.id])
  await db.execute('DELETE FROM timetable_venue_reviews WHERE document_id = $1', [document.id])
  for (const session of document.sessions) {
    await db.execute(
      `INSERT INTO timetable_sessions
       (id, document_id, day, date, start_time, end_time, course_code, course_name, venue, lecturer, venue_status, venue_candidates_json, source_reference, source_text)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        session.id, document.id, session.day, session.date ?? '', session.startTime, session.endTime,
        session.courseCode, session.courseName, session.venue, session.lecturer,
        session.venueStatus ?? 'Needs Review', JSON.stringify(session.venueCandidates ?? []),
        session.sourceReference ?? '', session.sourceText ?? '',
      ],
    )
  }
  for (const review of document.venueReviews ?? []) {
    await db.execute(
      `INSERT INTO timetable_venue_reviews
       (id, document_id, day, date, start_time, end_time, course_codes_json, candidates_json, source_reference, source_text, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        review.id, document.id, review.day, review.date, review.startTime, review.endTime,
        JSON.stringify(review.courseCodes), JSON.stringify(review.candidates), review.sourceReference,
        review.sourceText, review.status,
      ],
    )
  }
}

export async function saveVenueDictionaryEntry(venue: VenueDictionaryEntry): Promise<void> {
  if (!isTauri()) {
    const venues = browserGet<VenueDictionaryEntry[]>('timetable-venues', [])
    browserSet('timetable-venues', [venue, ...venues.filter((item) => item.id !== venue.id)])
    return
  }
  const db = await getDatabase()
  await db.execute(
    `INSERT INTO venues (id, canonical_name, aliases_json, capacity, description, is_active)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT(id) DO UPDATE SET canonical_name=$2, aliases_json=$3, capacity=$4, description=$5, is_active=$6`,
    [venue.id, venue.canonicalName, JSON.stringify(venue.aliases), venue.capacity, venue.description, venue.active ? 1 : 0],
  )
}

export async function deleteVenueDictionaryEntry(id: string): Promise<void> {
  if (!isTauri()) {
    browserSet('timetable-venues', browserGet<VenueDictionaryEntry[]>('timetable-venues', []).filter((venue) => venue.id !== id))
    return
  }
  const db = await getDatabase()
  await db.execute('DELETE FROM venues WHERE id = $1', [id])
}

export async function deleteTimetableDocument(id: string): Promise<void> {
  if (!isTauri()) {
    browserSet('timetable-documents', browserGet<TimetableDocument[]>('timetable-documents', []).filter((document) => document.id !== id))
    return
  }
  const db = await getDatabase()
  await db.execute('DELETE FROM timetable_documents WHERE id = $1', [id])
}

export async function saveTimetablePreferences(preferences: TimetablePreferences): Promise<void> {
  if (!isTauri()) {
    browserSet('timetable-preferences', preferences)
    return
  }
  const db = await getDatabase()
  for (const [key, value] of Object.entries(preferences)) {
    await db.execute(
      'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT(key) DO UPDATE SET value=$2',
      [`timetable:${key}`, JSON.stringify(value)],
    )
  }
}

const databaseName = 'sqlite:my_local_vault.db'
let databasePromise: Promise<Database> | undefined

function getDatabase(): Promise<Database> {
  databasePromise ??= Database.load(databaseName)
  return databasePromise
}

function browserGet<T>(key: string, fallback: T): T {
  const stored = localStorage.getItem(`my-local-vault:${key}`)
  return stored === null ? fallback : JSON.parse(stored) as T
}

function browserSet<T>(key: string, value: T): void {
  localStorage.setItem(`my-local-vault:${key}`, JSON.stringify(value))
}

function formatDate(value: string): string {
  const date = new Date(value.replace(' ', 'T') + (value.includes('Z') ? '' : 'Z'))
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(date)
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  if (bytes >= 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${bytes} B`
}

export async function initializeVault(): Promise<VaultState> {
  if (!isTauri()) {
    const records = browserGet<VaultRecord[]>('records', [])
    return {
      forms: browserGet<VaultForm[]>('forms', []).map((form) => ({
        ...form,
        records: records.filter((record) => record.formId === form.id).length,
      })),
      records,
      files: browserGet('files', []),
      collections: browserGet('collections', []),
      settings: { ...defaultSettings, ...browserGet('settings', {}) },
      activities: browserGet('activities', []),
    }
  }

  const db = await getDatabase()
  await db.execute('PRAGMA foreign_keys = ON')
  const [forms, records, files, collections, settings, activities] = await Promise.all([
    db.select<Array<{ id: string; title: string; category: string; description: string; fields_json: string; color: string; updated_at: string; records: number }>>(
      `SELECT forms.*, COUNT(records.id) AS records
       FROM forms LEFT JOIN records ON records.form_id = forms.id
       GROUP BY forms.id ORDER BY forms.updated_at DESC`,
    ),
    db.select<Array<{ id: string; name: string; form_id: string; form_title: string; status: 'Complete' | 'Draft'; values_json: string; created_at: string }>>(
      `SELECT records.*, forms.title AS form_title FROM records
       JOIN forms ON forms.id = records.form_id ORDER BY records.created_at DESC`,
    ),
    db.select<Array<{ id: string; name: string; type: string; folder: string; size_bytes: number; stored_path: string; created_at: string }>>(
      'SELECT * FROM files ORDER BY created_at DESC',
    ),
    db.select<Array<{ id: string; name: string; form_id: string | null; status: OnlineCollection['status']; submissions: number; created_at: string }>>(
      'SELECT * FROM collections ORDER BY created_at DESC',
    ),
    db.select<Array<{ key: string; value: string }>>('SELECT key, value FROM settings'),
    db.select<VaultActivity[]>('SELECT id, action, detail, created_at AS createdAt FROM activity ORDER BY id DESC LIMIT 10'),
  ])
  const settingsObject = Object.fromEntries(settings.map(({ key, value }) => [key, JSON.parse(value)])) as Partial<VaultSettings>

  return {
    forms: forms.map((form) => ({
      id: form.id,
      title: form.title,
      category: form.category,
      description: form.description,
      fields: JSON.parse(form.fields_json) as FormField[],
      records: form.records,
      updated: formatDate(form.updated_at),
      color: form.color,
    })),
    records: records.map((record) => ({
      id: record.id,
      name: record.name,
      form: record.form_title,
      formId: record.form_id,
      date: formatDate(record.created_at),
      createdAt: new Date(record.created_at.replace(' ', 'T') + (record.created_at.includes('Z') ? '' : 'Z')).toISOString(),
      status: record.status,
      values: JSON.parse(record.values_json) as Record<string, string>,
    })),
    files: files.map((file) => ({
      id: file.id,
      name: file.name,
      type: file.type,
      folder: file.folder,
      size: formatSize(file.size_bytes),
      sizeBytes: file.size_bytes,
      updated: formatDate(file.created_at),
      updatedAt: new Date(file.created_at).getTime(),
      storedPath: file.stored_path,
    })),
    collections: collections.map((collection) => ({
      id: collection.id,
      name: collection.name,
      formId: collection.form_id,
      status: collection.status,
      submissions: collection.submissions,
      updated: formatDate(collection.created_at),
      color: 'blue',
    })),
    settings: { ...defaultSettings, ...settingsObject },
    activities,
  }
}

export async function saveForm(form: VaultForm): Promise<void> {
  if (!isTauri()) {
    const forms = browserGet<VaultForm[]>('forms', [])
    const next = [form, ...forms.filter((item) => item.id !== form.id)]
    browserSet('forms', next)
    return
  }

  const db = await getDatabase()
  await db.execute(
    `INSERT INTO forms (id, title, category, description, fields_json, color, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP)
     ON CONFLICT(id) DO UPDATE SET title=$2, category=$3, description=$4,
       fields_json=$5, color=$6, updated_at=CURRENT_TIMESTAMP`,
    [form.id, form.title, form.category, form.description, JSON.stringify(form.fields), form.color],
  )
}

export async function deleteForm(id: string): Promise<void> {
  if (!isTauri()) {
    browserSet('forms', browserGet<VaultForm[]>('forms', []).filter((form) => form.id !== id))
    browserSet('records', browserGet<VaultRecord[]>('records', []).filter((record) => record.formId !== id))
    browserSet('collections', browserGet<OnlineCollection[]>('collections', []).map((collection) => (
      collection.formId === id ? { ...collection, formId: null } : collection
    )))
    return
  }

  const db = await getDatabase()
  await db.execute('DELETE FROM forms WHERE id = $1', [id])
}

export async function saveRecord(record: VaultRecord): Promise<void> {
  if (!isTauri()) {
    browserSet('records', [record, ...browserGet<VaultRecord[]>('records', []).filter((item) => item.id !== record.id)])
    return
  }

  const db = await getDatabase()
  await db.execute(
    `INSERT INTO records (id, form_id, name, status, values_json) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT(id) DO UPDATE SET form_id=$2, name=$3, status=$4, values_json=$5`,
    [record.id, record.formId, record.name, record.status, JSON.stringify(record.values)],
  )
}

export async function deleteRecord(id: string): Promise<void> {
  if (!isTauri()) {
    browserSet('records', browserGet<VaultRecord[]>('records', []).filter((record) => record.id !== id))
    return
  }
  const db = await getDatabase()
  await db.execute('DELETE FROM records WHERE id = $1', [id])
}

export async function saveFile(file: File): Promise<VaultFile> {
  const id = crypto.randomUUID()
  const type = file.name.split('.').pop()?.toUpperCase() ?? 'FILE'
  const storedPath = `vault-files/${id}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
  if (isTauri()) {
    await mkdir('vault-files', { baseDir: BaseDirectory.AppData, recursive: true })
    await writeFile(storedPath, new Uint8Array(await file.arrayBuffer()), { baseDir: BaseDirectory.AppData })
  } else {
    await saveBrowserFile(id, file)
  }

  const entry: VaultFile = {
    id,
    name: file.name,
    type,
    folder: 'Uploads',
    size: formatSize(file.size),
    sizeBytes: file.size,
    updated: 'Just now',
    updatedAt: Date.now(),
    storedPath,
  }

  if (!isTauri()) {
    browserSet('files', [entry, ...browserGet<VaultFile[]>('files', [])])
    return entry
  }

  const db = await getDatabase()
  await db.execute(
    'INSERT INTO files (id, name, type, folder, size_bytes, stored_path) VALUES ($1, $2, $3, $4, $5, $6)',
    [entry.id, entry.name, entry.type, entry.folder, entry.sizeBytes, entry.storedPath],
  )
  return entry
}

export async function deleteVaultFile(file: VaultFile): Promise<void> {
  if (!isTauri()) {
    await deleteBrowserFile(file.id)
    browserSet('files', browserGet<VaultFile[]>('files', []).filter((item) => item.id !== file.id))
    browserSet('timetable-documents', browserGet<TimetableDocument[]>('timetable-documents', []).filter((item) => item.fileId !== file.id))
    return
  }

  if (await exists(file.storedPath, { baseDir: BaseDirectory.AppData })) {
    await remove(file.storedPath, { baseDir: BaseDirectory.AppData })
  }
  const db = await getDatabase()
  await db.execute(
    'DELETE FROM timetable_sessions WHERE document_id IN (SELECT id FROM timetable_documents WHERE file_id = $1)',
    [file.id],
  )
  await db.execute('DELETE FROM timetable_documents WHERE file_id = $1', [file.id])
  await db.execute('DELETE FROM files WHERE id = $1', [file.id])
}

export async function readVaultFile(file: VaultFile): Promise<Uint8Array> {
  if (isTauri()) return readFile(file.storedPath, { baseDir: BaseDirectory.AppData })

  return new Promise((resolve, reject) => {
    const request = indexedDB.open('my-local-vault-files', 1)
    request.onerror = () => reject(new Error('Could not open browser file storage', { cause: request.error }))
    request.onsuccess = () => {
      const transaction = request.result.transaction('files', 'readonly')
      const getRequest = transaction.objectStore('files').get(file.id) as IDBRequest<Blob | undefined>
      getRequest.onsuccess = async () => {
        try {
          if (!getRequest.result) {
            reject(new Error(`The stored file "${file.name}" could not be found.`))
            return
          }
          resolve(new Uint8Array(await getRequest.result.arrayBuffer()))
        } catch (error) {
          reject(error)
        } finally {
          request.result.close()
        }
      }
      getRequest.onerror = () => reject(new Error('Could not read the stored file', { cause: getRequest.error }))
    }
  })
}

export async function createFolder(folder: string): Promise<void> {
  if (!folder.trim() || folder !== folder.trim() || folder.length > 100 || /[\\/:*?"<>|]/.test(folder) || folder === '.' || folder === '..') {
    throw new Error('Folder names must be 1-100 characters and cannot contain path or reserved characters.')
  }
  if (isTauri()) {
    await mkdir(`vault-files/${folder}`, { baseDir: BaseDirectory.AppData, recursive: true })
    const db = await getDatabase()
    await db.execute('INSERT OR IGNORE INTO folders (name) VALUES ($1)', [folder])
    return
  }
  browserSet('folders', [...new Set([...browserGet<string[]>('folders', []), folder])])
}

export async function getFolders(): Promise<string[]> {
  if (!isTauri()) return browserGet('folders', [])
  const db = await getDatabase()
  const folders = await db.select<Array<{ name: string }>>('SELECT name FROM folders ORDER BY name')
  return folders.map(({ name }) => name)
}

export function isDesktopVault(): boolean {
  return isTauri()
}

export async function saveCollection(collection: OnlineCollection): Promise<void> {
  if (!isTauri()) {
    browserSet('collections', [collection, ...browserGet<OnlineCollection[]>('collections', []).filter((item) => item.id !== collection.id)])
    return
  }
  const db = await getDatabase()
  await db.execute(
    'INSERT INTO collections (id, name, form_id, status, submissions) VALUES ($1, $2, $3, $4, $5)',
    [collection.id, collection.name, collection.formId, collection.status, collection.submissions],
  )
}

export async function saveSettings(settings: VaultSettings): Promise<void> {
  if (!isTauri()) {
    browserSet('settings', settings)
    return
  }

  const db = await getDatabase()
  for (const [key, value] of Object.entries(settings)) {
    await db.execute(
      'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT(key) DO UPDATE SET value=$2',
      [key, JSON.stringify(value)],
    )
  }
}

export async function logActivity(action: string, detail: string): Promise<void> {
  if (!isTauri()) {
    const activity: VaultActivity = { id: Date.now(), action, detail, createdAt: new Date().toISOString() }
    browserSet('activities', [activity, ...browserGet<VaultActivity[]>('activities', [])].slice(0, 10))
    return
  }

  const db = await getDatabase()
  await db.execute('INSERT INTO activity (action, detail) VALUES ($1, $2)', [action, detail])
}

function saveBrowserFile(id: string, file: File): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('my-local-vault-files', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('files')
    request.onerror = () => reject(new Error('Could not open browser file storage', { cause: request.error }))
    request.onsuccess = () => {
      const transaction = request.result.transaction('files', 'readwrite')
      transaction.objectStore('files').put(file, id)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(new Error('Could not save uploaded file', { cause: transaction.error }))
    }
  })
}

function deleteBrowserFile(id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('my-local-vault-files', 1)
    request.onerror = () => reject(new Error('Could not open browser file storage', { cause: request.error }))
    request.onsuccess = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('files')) {
        db.close()
        resolve()
        return
      }
      const transaction = db.transaction('files', 'readwrite')
      transaction.objectStore('files').delete(id)
      transaction.oncomplete = () => {
        db.close()
        resolve()
      }
      transaction.onerror = () => {
        db.close()
        reject(new Error('Could not delete the stored file', { cause: transaction.error }))
      }
      transaction.onabort = () => {
        db.close()
        reject(new Error('Could not delete the stored file', { cause: transaction.error }))
      }
    }
  })
}
