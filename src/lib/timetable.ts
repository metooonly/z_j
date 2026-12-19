import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import mammoth from 'mammoth'
import { createWorker } from 'tesseract.js'
import ocrWorkerUrl from 'tesseract.js/dist/worker.min.js?url'
import ocrCoreUrl from 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url'
import englishModelUrl from '@tesseract.js-data/eng/4.0.0/eng.traineddata.gz?url'
import { timetableDays } from './vault'
import type { TimetableDay, TimetableSession, TimetableVenueReview, VenueDictionaryEntry } from './vault'
import { candidatesFromVenueMatches, extractVenueMatches, venueStatusForCandidates } from './venueRecognition'
import { alignOmittedBreakCells, parseMatrixCell, parseRoomRowCell } from './matrixVenueParser'
import { extractCourseCodeMatches, looksLikeUnparsedCourseCode } from './courseCode'
import { extractTimeRangeParts, inferMatrixTimeSlots } from './matrixTime'
import { dateFromTimetableText, dayFromTimetableText } from './timetableDate'

export type TimetableExtraction = {
  sheets: string[]
  sessions: TimetableSession[]
  text: string
  rows: string[][]
  usedOcr: boolean
  warnings: string[]
  venueReviews: TimetableVenueReview[]
}

export type ExtractionProgress = (message: string) => void

const MAX_FILE_SIZE = 25 * 1024 * 1024
const MAX_PDF_PAGES = 30

export type TimetableColumn = 'day' | 'date' | 'startTime' | 'endTime' | 'courseCode' | 'courseName' | 'venue' | 'lecturer'
export type TimetableColumnMapping = Partial<Record<TimetableColumn, number>>
type Column = TimetableColumn
type HeaderMapping = TimetableColumnMapping
type UnparsedCourseCell = { sourceReference: string; sourceText: string }
type MatrixExtraction = {
  sessions: TimetableSession[]
  venueReviews: TimetableVenueReview[]
  unparsedCourseCells: UnparsedCourseCell[]
}

const headerAliases: Record<Column, string[]> = {
  day: ['day', 'weekday', 'siku'],
  date: ['date', 'examdate', 'classdate', 'tarehe'],
  startTime: ['start', 'starttime', 'from', 'timefrom', 'begin', 'begins', 'mudawakuanza', 'kuanza'],
  endTime: ['end', 'endtime', 'to', 'timeto', 'finish', 'until', 'mudawakumaliza', 'kumaliza'],
  courseCode: ['coursecode', 'unitcode', 'subjectcode', 'modulecode', 'msimbokozi', 'msimbosomo'],
  courseName: ['coursename', 'unitname', 'subjectname', 'modulename', 'title', 'jinalakozi', 'jinalasomo'],
  venue: ['venue', 'room', 'location', 'classroom', 'place', 'ukumbi', 'chumba', 'mahali'],
  lecturer: ['lecturer', 'instructor', 'teacher', 'tutor', 'facilitator', 'mhadhiri'],
}

function normalized(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function escapePattern(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function isDay(value: string): value is TimetableDay {
  return timetableDays.some((day) => day.toLowerCase() === value.trim().toLowerCase())
}

function dayFromText(value: string): TimetableDay | undefined {
  return dayFromTimetableText(value)
}

export function normalizeTimetableTime(value: string): string {
  const normalizedTime = value.trim().replace(/(\d)\s*[:.]\s*(\d{2})/g, '$1:$2')
  const match = normalizedTime.match(/\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\b/i)
  if (!match) return ''
  let hour = Number(match[1])
  const minute = Number(match[2] ?? '0')
  const meridiem = match[3]?.toLowerCase().replace(/\./g, '')
  if (hour > 23 || minute > 59) return ''
  if (meridiem) {
    if (hour < 1) return ''
    if (hour <= 12) {
      if (meridiem === 'pm' && hour < 12) hour += 12
      if (meridiem === 'am' && hour === 12) hour = 0
    }
  }
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

function timeRange(value: string, warnings?: string[]): [string, string] {
  const [startPart, endPart] = extractTimeRangeParts(value)
  if (!startPart || !endPart) return ['', '']
  const startTime = normalizeTimetableTime(startPart)
  let endTime = normalizeTimetableTime(endPart)
  const startHour = Number(startTime.slice(0, 2))
  const endIsMidnight = /^\s*12\s*[:.]\s*0{1,2}\s*a\.?m\.?\s*$/i.test(endPart)
  if (endIsMidnight && startHour >= 6 && startHour < 12 && endTime <= startTime) {
    endTime = '12:00'
    const warning = 'The source labels a daytime end time as 12 AM; it was interpreted as 12 PM (noon). Check the affected slot before saving.'
    if (warnings && !warnings.includes(warning)) warnings.push(warning)
  }
  return [startTime, endTime]
}

function courseCodeFrom(value: string): string {
  return extractCourseCodeMatches(value)[0]?.code ?? ''
}

function dayFromMatrixCell(value: string): TimetableDay | undefined {
  return dayFromTimetableText(value)
}

function extractMatrixTableSessions(
  rows: string[][],
  warnings: string[],
  venueDictionary: VenueDictionaryEntry[],
  tableNumber: number,
  tableDay?: TimetableDay,
): MatrixExtraction {
  const headerIndex = rows.findIndex((row) =>
    row.filter((cell) => timeRange(cell).every(Boolean)).length >= 1 &&
    (['day', 'weekday', 'date', 'siku', 'tarehe'].some((header) => normalized(row[0] ?? '').includes(header)) ||
      ['room', 'venue', 'location', 'classroom', 'ukumbi', 'chumba'].some((header) => normalized(row[0] ?? '').includes(header))),
  )
  if (headerIndex < 0) return { sessions: [], venueReviews: [], unparsedCourseCells: [] }

  const alignedRows = alignOmittedBreakCells(rows, headerIndex)
  const headers = alignedRows[headerIndex]
  const timeSlots = inferMatrixTimeSlots(headers, (header) => timeRange(header, warnings))
  headers.forEach((header, index) => {
    const [start, end] = extractTimeRangeParts(header)
    if (!start || !end || (timeSlots[index]?.[0] && timeSlots[index]?.[1])) return
    const [startTime, endTime] = timeRange(header)
    if (startTime && endTime && endTime <= startTime) timeSlots[index] = [startTime, '']
    const warning = `The session column "${header}" has an invalid or ambiguous end time. Its courses were kept without an end time; check the source timetable.`
    if (!warnings.includes(warning)) warnings.push(warning)
  })
  const firstHeader = normalized(headers[0] ?? '')
  const roomRows = ['room', 'venue', 'location', 'classroom', 'ukumbi', 'chumba'].some((header) => firstHeader.includes(header))
  if (roomRows) {
    if (!tableDay) return { sessions: [], venueReviews: [], unparsedCourseCells: [] }
    const sessions: TimetableSession[] = []
    const unparsedCourseCells: UnparsedCourseCell[] = []
    for (let rowIndex = headerIndex + 1; rowIndex < alignedRows.length; rowIndex += 1) {
      const row = alignedRows[rowIndex]
      const venueLabel = row[0]?.trim() ?? ''
      if (!venueLabel) continue
      for (let column = 1; column < row.length; column += 1) {
        const [startTime, endTime] = timeSlots[column] ?? ['', '']
        const sourceText = row[column]?.trim() ?? ''
        if (!startTime || !sourceText) continue
        const parsed = parseRoomRowCell(sourceText, venueLabel, venueDictionary)
        if (!parsed.courseCodes.length && looksLikeUnparsedCourseCode(sourceText)) {
          unparsedCourseCells.push({
            sourceReference: `Table ${tableNumber}, row ${rowIndex + 1}, column ${column + 1}`,
            sourceText,
          })
        }
        if (!parsed.candidate) continue
        for (const courseCode of parsed.courseCodes) {
          sessions.push({
            id: crypto.randomUUID(),
            day: tableDay,
            date: '',
            startTime,
            endTime,
            courseCode,
            courseName: '',
            venue: parsed.candidate.canonicalName,
            lecturer: '',
            venueStatus: venueStatusForCandidates([parsed.candidate], parsed.candidate.recognized),
            venueCandidates: [parsed.candidate],
            sourceReference: `Table ${tableNumber}, row ${rowIndex + 1}, column ${column + 1}`,
            sourceText,
          })
        }
      }
    }
    return { sessions, venueReviews: [], unparsedCourseCells }
  }

  const sessions: TimetableSession[] = []
  const venueReviews: TimetableVenueReview[] = []
  const unparsedCourseCells: UnparsedCourseCell[] = []
  let currentDay: TimetableDay | undefined
  let currentDate = ''

  for (let rowIndex = headerIndex + 1; rowIndex < alignedRows.length; rowIndex += 1) {
    const row = alignedRows[rowIndex]
    const rowLabel = row[0]?.trim() ?? ''
    const explicitDay = dayFromMatrixCell(rowLabel)
    const explicitDate = dateFromTimetableText(rowLabel)
    const rowDay = explicitDay ?? currentDay
    if (explicitDate) currentDate = explicitDate
    else if (explicitDay && rowLabel) currentDate = ''
    if (!rowDay) {
      for (let column = 1; column < row.length; column += 1) {
        const [startTime] = timeSlots[column] ?? ['', '']
        const sourceText = row[column]?.trim() ?? ''
        if (startTime && looksLikeUnparsedCourseCode(sourceText)) {
          unparsedCourseCells.push({
            sourceReference: `Table ${tableNumber}, row ${rowIndex + 1}, column ${column + 1}`,
            sourceText,
          })
        }
      }
      continue
    }
    currentDay = rowDay
    for (let column = 1; column < row.length; column += 1) {
      const [startTime, endTime] = timeSlots[column] ?? ['', '']
      if (!startTime) continue
      const sourceText = row[column].trim()
      if (!sourceText) continue
      const sourceReference = `Table ${tableNumber}, row ${rowIndex + 1}, column ${column + 1}`
      const parsed = parseMatrixCell(sourceText, venueDictionary)
      if (parsed.hasUnparsedCourseCode && !parsed.assignments.size && !parsed.strays.length && !parsed.pool.length) {
        unparsedCourseCells.push({ sourceReference, sourceText })
      }

      const sourceDate = explicitDate || currentDate
      const addReview = (label: string, candidates: ReturnType<typeof candidatesFromVenueMatches>, text: string) => {
        if (!candidates.length) return
        venueReviews.push({
          id: crypto.randomUUID(),
          day: rowDay,
          date: sourceDate,
          startTime,
          endTime,
          courseCodes: [],
          candidates,
          sourceReference: `${sourceReference} (${label})`,
          sourceText: text,
          status: 'Needs Review',
        })
      }
      addReview('unassigned venue text', parsed.strays, parsed.strayText)
      addReview('shared venue pool', parsed.pool, parsed.poolText)

      for (const [courseCode, assignment] of parsed.assignments) {
        const venue = assignment.candidates.map((candidate) => candidate.canonicalName).join(', ')
        sessions.push({
          id: crypto.randomUUID(),
          day: rowDay,
          date: sourceDate,
          startTime,
          endTime,
          courseCode,
          courseName: '',
          venue,
          lecturer: '',
          venueStatus: venueStatusForCandidates(assignment.candidates, assignment.clear),
          venueCandidates: assignment.candidates,
          sourceReference,
          sourceText,
        })
      }
    }
  }
  return { sessions, venueReviews, unparsedCourseCells }
}

function extractMatrixSessions(
  tables: string[][][],
  warnings: string[],
  venueDictionary: VenueDictionaryEntry[],
  tableDays: Array<TimetableDay | undefined> = [],
): MatrixExtraction {
  return tables.reduce<MatrixExtraction>((result, rows, index) => {
    const extracted = extractMatrixTableSessions(rows, warnings, venueDictionary, index + 1, tableDays[index])
    result.sessions.push(...extracted.sessions)
    result.venueReviews.push(...extracted.venueReviews)
    result.unparsedCourseCells.push(...extracted.unparsedCourseCells)
    return result
  }, { sessions: [] as TimetableSession[], venueReviews: [] as TimetableVenueReview[], unparsedCourseCells: [] })
}

function addUnparsedCourseWarning(warnings: string[], cells: UnparsedCourseCell[]): void {
  if (!cells.length) return
  const examples = cells.slice(0, 3).map(({ sourceReference, sourceText }) =>
    `${sourceReference}: "${sourceText.slice(0, 100)}${sourceText.length > 100 ? '…' : ''}"`,
  )
  const remaining = cells.length - examples.length
  warnings.push(
    `Possible course entries in ${cells.length} source cell${cells.length === 1 ? '' : 's'} could not be matched automatically. Check ${examples.join('; ')}${remaining ? `; and ${remaining} more cell${remaining === 1 ? '' : 's'}` : ''}.`,
  )
}

function headerMapping(row: string[]): HeaderMapping | undefined {
  const mapping: HeaderMapping = {}
  row.forEach((value, index) => {
    const header = normalized(value)
    for (const [column, aliases] of Object.entries(headerAliases) as [Column, string[]][]) {
      if (aliases.includes(header) || aliases.some((alias) => header.startsWith(alias))) mapping[column] = index
    }
  })
  return mapping.courseCode !== undefined && (mapping.day !== undefined || mapping.startTime !== undefined)
    ? mapping
    : undefined
}

function parseGridRow(
  row: string[],
  mapping: HeaderMapping | undefined,
  previousDay: string,
  venueDictionary: VenueDictionaryEntry[] = [],
  sourceReference = '',
): { session?: Omit<TimetableSession, 'id'>; day: string } {
  const value = (column: Column) => mapping?.[column] === undefined ? '' : (row[mapping[column]!] ?? '').trim()
  const cells = row.map((cell) => cell.trim()).filter(Boolean)
  const dayCell = mapping?.day === undefined ? cells.find((cell) => dayFromText(cell)) ?? '' : (row[mapping.day] ?? '').trim()
  const resolvedDay = dayFromText(dayCell) ?? dayFromText(value('date'))
  const day: TimetableDay | '' = resolvedDay ?? (isDay(previousDay) ? previousDay : '')
  const timeText = mapping?.startTime === undefined ? cells.find((cell) => timeRange(cell).every(Boolean)) ?? '' : value('startTime')
  let [startTime, endTime] = mapping?.endTime === undefined ? timeRange(timeText) : [normalizeTimetableTime(timeText), normalizeTimetableTime(value('endTime'))]
  if (!startTime || !endTime) {
    const combined = cells.find((cell) => timeRange(cell).every(Boolean))
    if (combined) [startTime, endTime] = timeRange(combined)
  }
  const rawCode = value('courseCode') || cells.find((cell) => courseCodeFrom(cell)) || ''
  const courseCode = courseCodeFrom(rawCode)
  if (!day || !startTime || !endTime || !courseCode) return { day }

  const mappedName = value('courseName')
  const courseName = mappedName || cells.find((cell) => cell !== dayCell && cell !== rawCode && !timeRange(cell).every(Boolean) && cell !== value('venue') && cell !== value('lecturer')) || ''
  const rawVenue = value('venue')
  const courseRanges = [...rawCode.matchAll(new RegExp(escapePattern(courseCode), 'gi'))]
    .map((match) => [match.index, match.index + match[0].length] as [number, number])
  const venueCandidates = candidatesFromVenueMatches(rawVenue
    ? extractVenueMatches(rawVenue, venueDictionary)
    : extractVenueMatches(cells.find((cell) => cell.includes(courseCode)) ?? '', venueDictionary, courseRanges))
  const venue = rawVenue || venueCandidates.map((candidate) => candidate.canonicalName).join(', ')
  return {
    day,
    session: {
      day,
      date: dateFromTimetableText(value('date') || dayCell),
      startTime,
      endTime,
      courseCode,
      courseName,
      venue,
      lecturer: value('lecturer'),
      venueStatus: rawVenue ? venueStatusForCandidates(venueCandidates, true) : venueStatusForCandidates(venueCandidates, venueCandidates.length > 0),
      venueCandidates,
      sourceReference,
      sourceText: row.filter(Boolean).join(' | '),
    },
  }
}

function extractSessions(rows: string[][], venueDictionary: VenueDictionaryEntry[] = []): TimetableSession[] {
  let mapping: HeaderMapping | undefined
  let previousDay = ''
  const sessions: TimetableSession[] = []
  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex]
    const candidateMapping = headerMapping(row)
    if (candidateMapping) {
      mapping = candidateMapping
      continue
    }
    const parsed = parseGridRow(row, mapping, previousDay, venueDictionary, `Row ${rowIndex + 1}`)
    previousDay = parsed.day
    if (parsed.session) sessions.push({ id: crypto.randomUUID(), ...parsed.session })
  }
  return sessions
}

export function mapTimetableRows(
  rows: string[][],
  mapping: TimetableColumnMapping,
  venueDictionary: VenueDictionaryEntry[] = [],
): TimetableSession[] {
  let previousDay = ''
  const start = headerMapping(rows[0] ?? []) ? 1 : 0
  const sessions: TimetableSession[] = []
  for (const row of rows.slice(start)) {
    const parsed = parseGridRow(row, mapping, previousDay, venueDictionary, `Row ${start + sessions.length + 1}`)
    previousDay = parsed.day
    if (parsed.session) sessions.push({ id: crypto.randomUUID(), ...parsed.session })
  }
  return sessions
}

export function timetableColumnName(index: number, headerRow: string[]): string {
  return headerRow[index]?.trim() || `Column ${index + 1}`
}

function textRows(text: string): string[][] {
  return text.split(/\r?\n/).map((line) => line.split(/\t+|\s{2,}|\|/).map((cell) => cell.trim()).filter(Boolean)).filter((row) => row.length)
}

async function extractExcel(file: File): Promise<{ sheets: string[]; rows: string[][]; tables: string[][][] }> {
  const { default: ExcelJS } = await import('exceljs')
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(await file.arrayBuffer())
  const rows: string[][] = []
  const tables: string[][][] = []
  for (const sheet of workbook.worksheets) {
    const sheetRows: string[][] = []
    for (let rowIndex = 1; rowIndex <= sheet.rowCount; rowIndex += 1) {
      const row = sheet.getRow(rowIndex)
      const values = Array.from({ length: sheet.columnCount }, (_, index) => row.getCell(index + 1).text.trim())
      if (values.some(Boolean)) {
        rows.push(values)
        sheetRows.push(values)
      }
    }
    tables.push(sheetRows)
  }
  return { sheets: workbook.worksheets.map((sheet) => sheet.name), rows, tables }
}

async function extractDocx(file: File): Promise<{ text: string; tableRows: string[][]; tables: string[][][]; tableDays: Array<TimetableDay | undefined> }> {
  const result = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() })
  const document = new DOMParser().parseFromString(result.value, 'text/html')
  const tableElements = Array.from(document.querySelectorAll('table'))
  const tableDayByElement = new Map<HTMLTableElement, TimetableDay | undefined>()
  let currentDay: TimetableDay | undefined
  for (const child of Array.from(document.body.children)) {
    if (child.tagName.toLowerCase() === 'table') {
      tableDayByElement.set(child as HTMLTableElement, currentDay)
      continue
    }
    currentDay = dayFromMatrixCell(child.textContent ?? '') ?? currentDay
    for (const table of Array.from(child.querySelectorAll('table'))) {
      tableDayByElement.set(table, currentDay)
    }
  }
  const tables = tableElements.map((table) =>
    Array.from(table.querySelectorAll('tr')).map((row) =>
      Array.from(row.querySelectorAll('th, td')).map((cell) => {
        const textWithLineBreaks = (block: Element) => {
          const clone = block.cloneNode(true) as Element
          clone.querySelectorAll('br').forEach((lineBreak) => lineBreak.replaceWith('\n'))
          return clone.textContent?.trim() ?? ''
        }
        const blocks = Array.from(cell.querySelectorAll('p, li'))
          .filter((block) => !block.parentElement?.closest('p, li'))
          .map(textWithLineBreaks)
          .filter(Boolean)
        return blocks.length ? blocks.join('\n') : cell.textContent?.trim() ?? ''
      }),
    ).filter((row) => row.some(Boolean)),
  )
  const tableDays = tableElements.map((table) => tableDayByElement.get(table))
  const rows = tables.flat()
  const text = rows.length
    ? rows.map((row) => row.join('\t')).join('\n')
    : (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value
  return { text, tableRows: rows, tables, tableDays }
}

async function extractPdf(file: File, progress: ExtractionProgress): Promise<{ text: string; scanned: boolean }> {
  GlobalWorkerOptions.workerSrc = pdfWorkerUrl
  const loadingTask = getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    useWorkerFetch: false,
    stopAtErrors: true,
  })

  const pdfDocument = await loadingTask.promise
  try {
    if (pdfDocument.numPages > MAX_PDF_PAGES) {
      throw new Error(`PDFs are limited to ${MAX_PDF_PAGES} pages for local processing.`)
    }
    const pages: string[] = []
    for (let pageNumber = 1; pageNumber <= pdfDocument.numPages; pageNumber += 1) {
      const page = await pdfDocument.getPage(pageNumber)
      const content = await page.getTextContent()
      const lines = new Map<number, Array<{ x: number; text: string }>>()
      for (const item of content.items) {
        if (!('str' in item) || !item.str.trim()) continue
        const y = Math.round(item.transform[5] / 3) * 3
        const line = lines.get(y) ?? []
        line.push({ x: item.transform[4], text: item.str.trim() })
        lines.set(y, line)
      }
      const pageText = [...lines.entries()]
        .sort(([left], [right]) => right - left)
        .map(([, line]) => line.sort((a, b) => a.x - b.x).map((item) => item.text).join('\t'))
        .join('\n')
      pages.push(pageText)
    }
    const text = pages.join('\n')
    if (text.replace(/\s/g, '').length > 40) return { text, scanned: false }

    progress(`No selectable text found. Running offline OCR on ${pdfDocument.numPages} pages...`)
    const model = await fetch(englishModelUrl)
    if (!model.ok) throw new Error('The bundled English OCR model could not be loaded.')
    const modelData = new Uint8Array(await model.arrayBuffer())
    const worker = await createWorker([{ code: 'eng', data: modelData }], 1, {
      workerPath: ocrWorkerUrl,
      corePath: ocrCoreUrl,
      cacheMethod: 'none',
      workerBlobURL: false,
    })
    try {
      for (let pageNumber = 1; pageNumber <= pdfDocument.numPages; pageNumber += 1) {
        progress(`Offline OCR: page ${pageNumber} of ${pdfDocument.numPages}...`)
        const page = await pdfDocument.getPage(pageNumber)
        const viewport = page.getViewport({ scale: 1.5 })
        const canvas = window.document.createElement('canvas')
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        const context = canvas.getContext('2d')
        if (!context) throw new Error('Could not prepare a page image for local OCR.')
        await page.render({ canvasContext: context, canvas, viewport }).promise
        pages[pageNumber - 1] = (await worker.recognize(canvas)).data.text
      }
    } finally {
      await worker.terminate()
    }
    return { text: pages.join('\n'), scanned: true }
  } finally {
    await loadingTask.destroy()
  }
}

export async function extractTimetable(
  file: File,
  progress: ExtractionProgress = () => undefined,
  venueDictionary: VenueDictionaryEntry[] = [],
): Promise<TimetableExtraction> {
  if (file.size > MAX_FILE_SIZE) throw new Error('Timetable documents are limited to 25 MB.')
  const extension = file.name.split('.').pop()?.toLowerCase()
  let text = ''
  let sheets: string[] = []
  let usedOcr = false
  const warnings: string[] = []

  if (extension === 'xlsx') {
    progress('Reading Excel worksheets offline...')
    const result = await extractExcel(file)
    sheets = result.sheets
    const matrix = extractMatrixSessions(result.tables, warnings, venueDictionary)
    addUnparsedCourseWarning(warnings, matrix.unparsedCourseCells)
    if (matrix.sessions.length || matrix.venueReviews.length) {
      return {
        sheets,
        sessions: matrix.sessions,
        venueReviews: matrix.venueReviews,
        rows: result.rows,
        text: result.rows.map((row) => row.join('\t')).join('\n'),
        usedOcr,
        warnings,
      }
    }
    const sessions = extractSessions(result.rows, venueDictionary)
    return { sheets, sessions, venueReviews: [], rows: result.rows, text: result.rows.map((row) => row.join('\t')).join('\n'), usedOcr, warnings }
  }
  if (extension === 'docx') {
    progress('Extracting Word text and tables offline...')
    const result = await extractDocx(file)
    text = result.text
    const matrix = extractMatrixSessions(result.tables, warnings, venueDictionary, result.tableDays)
    addUnparsedCourseWarning(warnings, matrix.unparsedCourseCells)
    if (matrix.sessions.length || matrix.venueReviews.length) {
      return { sheets, sessions: matrix.sessions, venueReviews: matrix.venueReviews, rows: result.tableRows, text, usedOcr, warnings }
    }
  } else if (extension === 'pdf') {
    progress('Reading PDF pages offline...')
    const result = await extractPdf(file, progress)
    text = result.text
    usedOcr = result.scanned
  } else {
    throw new Error('Choose a DOCX, text-based/scanned PDF, or XLSX timetable file.')
  }

  const rows = textRows(text)
  const matrix = extractMatrixSessions([rows], warnings, venueDictionary)
  addUnparsedCourseWarning(warnings, matrix.unparsedCourseCells)
  return {
    sheets,
    sessions: matrix.sessions.length || matrix.venueReviews.length ? matrix.sessions : extractSessions(rows, venueDictionary),
    venueReviews: matrix.sessions.length || matrix.venueReviews.length ? matrix.venueReviews : [],
    rows,
    text,
    usedOcr,
    warnings,
  }
}

