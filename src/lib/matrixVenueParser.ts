import type { VenueCandidate, VenueDictionaryEntry } from './vault'
import { candidatesFromVenueMatches, extractVenueMatches, normalizeVenueName } from './venueRecognition.ts'

// true: "A, B – V" and "A/B – V" share V. Set false to require review for comma-separated courses.
const COMMA_COURSES_SHARE_VENUES = true

const POOL_MARKER = /^\(\s*[A-Z]{3,8}\s*\)\s*[,;]?$/i
const LEADING_SEPARATOR = /^[\s,;]*[-–—:]/
const OPEN_ENDING = /[,;\-–—:]\s*$/
const BARE_VENUE = /^[\s,;\-–—:]*([A-Z]{2,6})[\s,;]*$/i

export type MatrixCellCandidate = VenueCandidate

export type ParsedMatrixCell = {
  assignments: Map<string, { candidates: MatrixCellCandidate[]; clear: boolean }>
  strays: MatrixCellCandidate[]
  strayText: string
  pool: MatrixCellCandidate[]
  poolText: string
}

export function alignOmittedBreakCells(rows: string[][], headerIndex: number): string[][] {
  const headers = rows[headerIndex] ?? []
  const breakColumn = headers.findIndex((header) => header.trim().toLowerCase() === 'break')
  if (breakColumn < 0) return rows
  return rows.map((row, index) => {
    if (index <= headerIndex || row.length !== headers.length - 1) return row
    return [...row.slice(0, breakColumn), '', ...row.slice(breakColumn)]
  })
}

type CourseMatch = {
  courseCode: string
  start: number
  end: number
}

function matrixCourseMatches(value: string): CourseMatch[] {
  const expression = /(?<![A-Z0-9])([A-Z]{1,6}(?:\s*\/\s*[A-Z]{1,6})?)\s*-?\s*(\d{3,5}[A-Z]?)(?![A-Z0-9])/gi
  return [...value.matchAll(expression)].map((match) => ({
    courseCode: `${match[1].replace(/\s*\/\s*/g, '/').trim()} ${match[2]}`.replace(/\s+/g, ' ').trim(),
    start: match.index,
    end: match.index + match[0].length,
  }))
}

function venueKey(value: string): string {
  return value.replace(/[\s-]+/g, '').toUpperCase()
}

export function parseRoomRowCell(
  courseText: string,
  venueLabel: string,
  venueDictionary: VenueDictionaryEntry[],
): { courseCodes: string[]; candidate?: MatrixCellCandidate } {
  const canonicalName = normalizeVenueName(venueLabel)
  if (!canonicalName) return { courseCodes: [] }
  const matchingEntry = venueDictionary.find((venue) => venue.active &&
    [venue.canonicalName, ...venue.aliases].some((alias) => venueKey(alias) === venueKey(canonicalName)))
  const courseCodes = [...new Set(matrixCourseMatches(courseText).map((course) => course.courseCode))]
  return {
    courseCodes,
    candidate: {
      canonicalName: matchingEntry?.canonicalName ?? canonicalName,
      sourceText: venueLabel.trim(),
      recognized: Boolean(matchingEntry),
    },
  }
}

export function parseMatrixCell(sourceText: string, venueDictionary: VenueDictionaryEntry[]): ParsedMatrixCell {
  const result: ParsedMatrixCell = { assignments: new Map(), strays: [], strayText: '', pool: [], poolText: '' }
  const merge = (target: MatrixCellCandidate[], extra: MatrixCellCandidate[]) => {
    for (const item of extra) {
      if (!target.some((existing) => existing.canonicalName === item.canonicalName)) target.push(item)
    }
  }
  const assign = (codes: string[], candidates: MatrixCellCandidate[], clear: boolean) => {
    for (const code of codes) {
      const entry = result.assignments.get(code) ?? { candidates: [], clear: true }
      merge(entry.candidates, candidates)
      entry.clear = entry.clear && clear
      result.assignments.set(code, entry)
    }
  }

  let pending: string[] = []
  let pendingOpen = false
  let lastCodes: string[] = []
  let lastOpenComma = false
  let inPool = false

  const flushPending = () => {
    if (pending.length) assign(pending, [], false)
    pending = []
    pendingOpen = false
  }

  for (const rawLine of sourceText.split(/\n+/)) {
    const line = rawLine.trim()
    if (!/[A-Za-z0-9]/.test(line)) {
      if (line.includes(',')) lastOpenComma = true
      continue
    }
    if (POOL_MARKER.test(line)) {
      flushPending()
      inPool = true
      continue
    }

    const courses = matrixCourseMatches(line)
    const ranges = courses.map(({ start, end }) => [start, end] as [number, number])
    const matches = extractVenueMatches(line, venueDictionary, ranges)

    if (courses.length) {
      if (pending.length && !pendingOpen) flushPending()
      const codes = [...pending, ...courses.map((course) => course.courseCode)]
      pending = []
      if (!matches.length) {
        pending = codes
        pendingOpen = OPEN_ENDING.test(line)
        continue
      }
      pendingOpen = false
      const lastCourseEnd = courses[courses.length - 1].end
      const venuesAfterCourses = matches.every((match) => match.start >= lastCourseEnd)
      const candidates = candidatesFromVenueMatches(matches)
      const venueSuffix = line.slice(lastCourseEnd)
      for (const bareMatch of venueSuffix.matchAll(/(?:^|[,;]\s*)([A-Z]{2,6})(?=\s*(?:[,;]|$))/g)) {
        const sourceText = bareMatch[1]
        if (!sourceText) continue
        const canonicalName = normalizeVenueName(sourceText)
        if (candidates.some((candidate) => candidate.canonicalName === canonicalName)) continue
        const recognized = venueDictionary.some((venue) => venue.active &&
          [venue.canonicalName, ...venue.aliases].some((alias) => venueKey(alias) === venueKey(canonicalName)))
        candidates.push({ canonicalName, sourceText, recognized })
      }
      if (candidates.length === 1) {
        assign(
          codes,
          candidates,
          venuesAfterCourses && (COMMA_COURSES_SHARE_VENUES || codes.length === 1),
        )
      } else if (candidates.length > 1) {
        merge(result.strays, candidates)
        result.strayText = [result.strayText, line].filter(Boolean).join('\n')
        for (const code of codes) {
          const entry = result.assignments.get(code) ?? { candidates: [], clear: false }
          entry.clear = false
          result.assignments.set(code, entry)
        }
      } else {
        for (const code of codes) {
          const entry = result.assignments.get(code) ?? { candidates: [], clear: false }
          entry.clear = false
          result.assignments.set(code, entry)
        }
      }
      lastCodes = codes
      lastOpenComma = /,\s*$/.test(line)
      continue
    }

    let candidates = candidatesFromVenueMatches(matches)
    if (!candidates.length && (pending.length || inPool)) {
      const bare = line.match(BARE_VENUE)
      if (bare) {
        const canonicalName = normalizeVenueName(bare[1])
        const recognized = venueDictionary.some((venue) => venue.active &&
          [venue.canonicalName, ...venue.aliases].some((alias) => venueKey(alias) === venueKey(canonicalName)))
        candidates = [{ canonicalName, sourceText: bare[1], recognized }]
      }
    }
    if (!candidates.length) continue

    if (inPool) {
      merge(result.pool, candidates)
      result.poolText = [result.poolText, line].filter(Boolean).join('\n')
    } else if (pending.length) {
      if (candidates.length === 1) {
        assign(pending, candidates, true)
      } else {
        merge(result.strays, candidates)
        result.strayText = [result.strayText, line].filter(Boolean).join('\n')
        for (const code of pending) {
          const entry = result.assignments.get(code) ?? { candidates: [], clear: false }
          entry.clear = false
          result.assignments.set(code, entry)
        }
      }
      lastCodes = pending
      pending = []
      pendingOpen = false
      lastOpenComma = /,\s*$/.test(line)
    } else if (lastCodes.length && LEADING_SEPARATOR.test(line)) {
      if (candidates.length === 1) assign(lastCodes, candidates, true)
      else {
        merge(result.strays, candidates)
        result.strayText = [result.strayText, line].filter(Boolean).join('\n')
        for (const code of lastCodes) {
          const entry = result.assignments.get(code) ?? { candidates: [], clear: false }
          entry.clear = false
          result.assignments.set(code, entry)
        }
      }
      lastOpenComma = /,\s*$/.test(line)
    } else if (lastCodes.length && lastOpenComma) {
      if (candidates.length === 1) assign(lastCodes, candidates, false)
      else {
        merge(result.strays, candidates)
        result.strayText = [result.strayText, line].filter(Boolean).join('\n')
        for (const code of lastCodes) {
          const entry = result.assignments.get(code) ?? { candidates: [], clear: false }
          entry.clear = false
          result.assignments.set(code, entry)
        }
      }
      lastOpenComma = /,\s*$/.test(line)
    } else {
      merge(result.strays, candidates)
      result.strayText = [result.strayText, line].filter(Boolean).join('\n')
    }
  }
  flushPending()
  return result
}
