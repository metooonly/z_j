export type CourseCodeMatch = {
  code: string
  start: number
  end: number
}

export function extractCourseCodeMatches(value: string): CourseCodeMatch[] {
  const expression = /(?<![A-Z0-9])([A-Z]{1,6}(?:(?:\s*\/\s*[A-Z]{1,6})|(?:\s+[A-Z]{1,6}))?)\s*-?\s*(\d{3,5}[A-Z]?)(?![A-Z0-9])/gi
  return [...value.matchAll(expression)].map((match) => ({
    code: `${match[1].replace(/\s*\/\s*/g, '/').trim()} ${match[2]}`.replace(/\s+/g, ' ').trim(),
    start: match.index,
    end: match.index + match[0].length,
  }))
}

export function looksLikeUnparsedCourseCode(value: string): boolean {
  return /(?:^|[\n,;])\s*[A-Z]{1,6}(?:(?:\s*\/\s*[A-Z]{1,6})|(?:\s+[A-Z]{1,6}))?\s+\d{1,2}[A-Z]?\b/i.test(value)
}
