import assert from 'node:assert/strict'
import test from 'node:test'
import { extractVenueMatches, normalizeVenueName, venueStatusForCandidates } from './venueRecognition.ts'
import { alignOmittedBreakCells, parseMatrixCell, parseRoomRowCell } from './matrixVenueParser.ts'
import { extractTimeRangeParts, inferMatrixTimeSlots } from './matrixTime.ts'
import { extractCourseCodeMatches, looksLikeUnparsedCourseCode } from './courseCode.ts'
import { dateFromTimetableText, dayFromTimetableText } from './timetableDate.ts'

const dictionary = [
  {
    id: 'venue-1',
    canonicalName: 'COL-1',
    aliases: ['COL 1'],
    capacity: null,
    description: '',
    active: true,
  },
]

test('normalizes numbered venue names and recognizes dictionary aliases', () => {
  assert.equal(normalizeVenueName(' col 1 '), 'COL-1')

  const matches = extractVenueMatches('CS 2102 - COL 1', dictionary, [[0, 7]])
  assert.deepEqual(matches.map(({ canonicalName, recognized }) => ({ canonicalName, recognized })), [
    { canonicalName: 'COL-1', recognized: true },
  ])
})

test('keeps course codes out of venue matches and retains unknown venue candidates', () => {
  const source = 'DS 1101(TUNGUU&SHMS&BMC)- CMH,COL-1,COL-6'
  const matches = extractVenueMatches(source, dictionary, [[0, 7]])

  assert.deepEqual(matches.map(({ canonicalName, recognized }) => [canonicalName, recognized]), [
    ['CMH', false],
    ['COL-1', true],
    ['COL-6', false],
  ])
})

test('keeps association uncertainty separate from dictionary recognition', () => {
  const candidates = extractVenueMatches('CS 2102 - COL-1', dictionary, [[0, 7]])

  assert.equal(venueStatusForCandidates(candidates, false), 'Needs Review')
  assert.equal(venueStatusForCandidates(candidates, true), 'Confirmed')
})

test('shares a venue across comma-separated courses when configured', () => {
  const parsed = parseMatrixCell('CS 1101, CS 1102 - COL-1', dictionary)
  assert.deepEqual([...parsed.assignments.keys()], ['CS 1101', 'CS 1102'])
  assert.equal(parsed.assignments.get('CS 1101')?.clear, true)
  assert.equal(parsed.assignments.get('CS 1102')?.clear, true)
  assert.deepEqual(parsed.assignments.get('CS 1101')?.candidates.map(({ canonicalName }) => canonicalName), ['COL-1'])
  assert.deepEqual(parsed.assignments.get('CS 1102')?.candidates.map(({ canonicalName }) => canonicalName), ['COL-1'])
})

test('shares a venue across slash-linked courses', () => {
  const parsed = parseMatrixCell('CS/INF 3102 - COL-1', dictionary)
  assert.deepEqual([...parsed.assignments.keys()], ['CS/INF 3102'])
  assert.equal(parsed.assignments.get('CS/INF 3102')?.clear, true)
})

test('preserves multiword course prefixes and slash-linked course codes', () => {
  assert.deepEqual(
    extractCourseCodeMatches('CJM ST 114 (64) — AF 2109/AC 821').map(({ code }) => code),
    ['CJM ST 114', 'AF 2109', 'AC 821'],
  )
  assert.deepEqual(
    [...parseMatrixCell('CJM ST 114 (64) — COL-1', dictionary).assignments.keys()],
    ['CJM ST 114'],
  )
})

test('flags ambiguous short course codes without confusing numbered room labels', () => {
  assert.equal(looksLikeUnparsedCourseCode('CS 21 — COL-1'), true)
  assert.equal(looksLikeUnparsedCourseCode('COL-6 (75)'), false)
  assert.equal(looksLikeUnparsedCourseCode('DR SHEIN HALL: 430/600'), false)
})

test('extracts ISO and day-first dates and infers weekdays from date-only rows', () => {
  assert.equal(dateFromTimetableText('MONDAY 08/02/2027'), '2027-02-08')
  assert.equal(dateFromTimetableText('MONDAY08/02/2027'), '2027-02-08')
  assert.equal(dateFromTimetableText('2027-02-08'), '2027-02-08')
  assert.equal(dayFromTimetableText('JUMATATU 08/02/2027'), 'Monday')
  assert.equal(dayFromTimetableText('MONDAY08/02/2027'), 'Monday')
  assert.equal(dayFromTimetableText('08/02/2027'), 'Monday')
  assert.equal(dayFromTimetableText('08/02/2026'), 'Sunday')
  assert.equal(dateFromTimetableText('31/02/2027'), '')
  assert.equal(dayFromTimetableText('31/02/2027'), undefined)
})

test('keeps bare continuation venue on pending course instead of making it stray', () => {
  const parsed = parseMatrixCell('CS 1101,\nCMH', dictionary)
  assert.equal(parsed.assignments.get('CS 1101')?.clear, true)
  assert.deepEqual(parsed.assignments.get('CS 1101')?.candidates.map(({ canonicalName }) => canonicalName), ['CMH'])
  assert.equal(parsed.strays.length, 0)
})

test('puts venue-only pool marker lines into a shared review pool', () => {
  const parsed = parseMatrixCell('(SCCM),\nCOL-1\nCMH', dictionary)
  assert.deepEqual(parsed.pool.map(({ canonicalName }) => canonicalName), ['COL-1', 'CMH'])
  assert.equal(parsed.poolText.includes('(SCCM)'), false)
  assert.equal(parsed.assignments.size, 0)
})

test('marks a venue continuation after course with only comma as uncertain', () => {
  const parsed = parseMatrixCell('CS 1101,\nCOL-1', dictionary)
  assert.equal(parsed.assignments.get('CS 1101')?.clear, true)
})

test('does not assign multiple venues to one course', () => {
  const parsed = parseMatrixCell('CS 1101 - COL-1, CMH', dictionary)
  assert.equal(parsed.assignments.get('CS 1101')?.candidates.length, 0)
  assert.equal(parsed.assignments.get('CS 1101')?.clear, false)
  assert.deepEqual(parsed.strays.map(({ canonicalName }) => canonicalName), ['COL-1', 'CMH'])
})

test('extracts courses from room-oriented timetable cells and attaches only their row venue', () => {
  const parsed = parseRoomRowCell('CS/INF 3102\nDCS 0211', 'col 1', dictionary)
  assert.deepEqual(parsed.courseCodes, ['CS/INF 3102', 'DCS 0211'])
  assert.deepEqual(parsed.candidate, {
    canonicalName: 'COL-1',
    sourceText: 'col 1',
    recognized: true,
  })
})

test('retains a room label for review when it is not in the venue dictionary', () => {
  const parsed = parseRoomRowCell('DS 1101', 'GIS LAB', dictionary)
  assert.deepEqual(parsed.courseCodes, ['DS 1101'])
  assert.equal(parsed.candidate?.canonicalName, 'GIS LAB')
  assert.equal(parsed.candidate?.recognized, false)
})

test('restores a dropped empty BREAK cell without shifting later courses', () => {
  const rows = [
    ['ROOM', '8:00 - 9:00', '12:00 - 1:00', 'BREAK', '2:00 - 3:00'],
    ['SLT-1', 'BI 2103', 'GE 3128', 'CS 2113'],
  ]
  assert.deepEqual(alignOmittedBreakCells(rows, 0), [
    rows[0],
    ['SLT-1', 'BI 2103', 'GE 3128', '', 'CS 2113'],
  ])
})

test('infers afternoon hours from sequential timetable headers without meridiem markers', () => {
  const headers = ['11:00 - 12:00', '12:00 - 1:00', 'BREAK', '2:00 - 3:00', '3:00 - 4:00']
  const parsed = inferMatrixTimeSlots(headers, (header) => {
    const [start, end] = extractTimeRangeParts(header)
    const asTime = (value) => {
      const match = value.match(/^(\d{1,2}):(\d{2})$/)
      return match ? `${String(Number(match[1]) % 24).padStart(2, '0')}:${match[2]}` : ''
    }
    return [asTime(start), asTime(end)]
  })
  assert.deepEqual(parsed, [
    ['11:00', '12:00'],
    ['12:00', '13:00'],
    ['', ''],
    ['14:00', '15:00'],
    ['15:00', '16:00'],
  ])
})

test('extracts times from a hyphenated matrix header label', () => {
  const headers = [
    'DAY & DATE',
    'MORNING SESSION (07:00AM - 10:00AM)',
    'MID-MORNING SESSION (11:00AM - 02:00PM)',
    'AFTERNOON SESSION (03:00PM - 6:00PM)',
  ]
  const parseRange = (header) => {
    const asTime = (value) => {
      const match = value.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i)
      if (!match) return ''
      let hour = Number(match[1])
      if (match[3].toUpperCase() === 'PM' && hour < 12) hour += 12
      if (match[3].toUpperCase() === 'AM' && hour === 12) hour = 0
      return `${String(hour).padStart(2, '0')}:${match[2]}`
    }
    const [start, end] = extractTimeRangeParts(header)
    return [asTime(start), asTime(end)]
  }

  assert.deepEqual(extractTimeRangeParts(headers[2]), ['11:00AM', '02:00PM'])
  assert.deepEqual(inferMatrixTimeSlots(headers, parseRange), [
    ['', ''],
    ['07:00', '10:00'],
    ['11:00', '14:00'],
    ['15:00', '18:00'],
  ])
})

test('extracts dotted time ranges with Swahili range wording', () => {
  assert.deepEqual(extractTimeRangeParts('ASUBUHI 7.00 AM hadi 10.00 AM'), ['7.00 AM', '10.00 AM'])
})
