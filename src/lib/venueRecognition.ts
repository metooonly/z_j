import type { VenueCandidate, VenueDictionaryEntry } from './vault'

export type VenueMatch = VenueCandidate & {
  start: number
  end: number
}

function normalizedVenueKey(value: string): string {
  return value.trim().toUpperCase().replace(/[\s-]+/g, '')
}

function canonicalVenueName(value: string): string {
  const cleaned = value.trim().toUpperCase()
  const numbered = cleaned.match(/^([A-Z]{2,6})[\s-]*(\d{1,3})$/)
  return numbered ? `${numbered[1]}-${numbered[2]}` : cleaned
}

export function normalizeVenueName(value: string): string {
  return canonicalVenueName(value)
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function dictionaryMatch(value: string, venues: VenueDictionaryEntry[]): VenueDictionaryEntry | undefined {
  const key = normalizedVenueKey(value)
  return venues.find((venue) => venue.active && [venue.canonicalName, ...venue.aliases].some((alias) => normalizedVenueKey(alias) === key))
}

export function extractVenueMatches(
  text: string,
  venues: VenueDictionaryEntry[],
  courseRanges: Array<[number, number]> = [],
): VenueMatch[] {
  const matches: VenueMatch[] = []
  const addMatch = (sourceText: string, start: number, end: number) => {
    if (courseRanges.some(([courseStart, courseEnd]) => start < courseEnd && end > courseStart)) return
    const dictionaryEntry = dictionaryMatch(sourceText, venues)
    const canonicalName = dictionaryEntry?.canonicalName ?? canonicalVenueName(sourceText)
    if (!canonicalName || matches.some((item) => item.canonicalName === canonicalName && item.start === start)) return
    matches.push({ canonicalName, sourceText, recognized: Boolean(dictionaryEntry), start, end })
  }

  for (const venue of venues.filter((item) => item.active)) {
    for (const alias of [venue.canonicalName, ...venue.aliases]) {
      const parts = alias.trim().split(/[\s-]+/).filter(Boolean)
      if (!parts.length) continue
      const pattern = parts.map(escapeRegExp).join('[\\s-]*')
      const expression = new RegExp(`(?<![A-Z0-9])${pattern}(?![A-Z0-9])`, 'gi')
      for (const match of text.matchAll(expression)) {
        addMatch(match[0], match.index, match.index + match[0].length)
      }
    }
  }

  const numberedExpression = /(?<![A-Z0-9])([A-Z]{2,6})[\s-]*(\d{1,3})(?![A-Z0-9])/gi
  for (const match of text.matchAll(numberedExpression)) {
    addMatch(match[0], match.index, match.index + match[0].length)
  }

  const acronymExpression = /[-–—:]\s*([A-Z]{2,5})(?=\s*(?:,|\/|$))/g
  for (const match of text.matchAll(acronymExpression)) {
    const start = match.index + match[0].lastIndexOf(match[1])
    addMatch(match[1], start, start + match[1].length)
  }

  return matches.sort((left, right) => left.start - right.start)
}

export function candidatesFromVenueMatches(matches: VenueMatch[]): VenueCandidate[] {
  return matches.map(({ canonicalName, sourceText, recognized }) => ({ canonicalName, sourceText, recognized }))
}

export function venueStatusForCandidates(
  candidates: VenueCandidate[],
  associationIsClear: boolean,
): 'Confirmed' | 'Needs Review' | 'Unrecognized' {
  if (!associationIsClear || candidates.length === 0) return 'Needs Review'
  return candidates.every((candidate) => candidate.recognized) ? 'Confirmed' : 'Unrecognized'
}
