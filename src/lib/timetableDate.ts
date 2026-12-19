import type { TimetableDay } from './vault'

const daysByWeekday: readonly TimetableDay[] = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]

const dayNames: Record<string, TimetableDay> = {
  monday: 'Monday',
  tuesday: 'Tuesday',
  wednesday: 'Wednesday',
  thursday: 'Thursday',
  friday: 'Friday',
  saturday: 'Saturday',
  sunday: 'Sunday',
  jumatatu: 'Monday',
  jumanne: 'Tuesday',
  jumatano: 'Wednesday',
  alhamisi: 'Thursday',
  ijumaa: 'Friday',
  jumamosi: 'Saturday',
  jumapili: 'Sunday',
}

function validIsoDate(year: number, month: number, day: number): string {
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return ''
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function dateFromTimetableText(value: string): string {
  const iso = value.match(/(?<!\d)(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?!\d)/)
  if (iso) return validIsoDate(Number(iso[1]), Number(iso[2]), Number(iso[3]))

  const dayFirst = value.match(/(?<!\d)(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?!\d)/)
  if (!dayFirst) return ''
  return validIsoDate(Number(dayFirst[3]), Number(dayFirst[2]), Number(dayFirst[1]))
}

export function dayFromTimetableText(value: string): TimetableDay | undefined {
  const dayMatch = value.match(/\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Jumatatu|Jumanne|Jumatano|Alhamisi|Ijumaa|Jumamosi|Jumapili)(?=\b|\d{1,2}[/-])/i)
  if (dayMatch) return dayNames[dayMatch[1].toLowerCase()]

  const date = dateFromTimetableText(value)
  if (!date) return undefined
  const [year, month, day] = date.split('-').map(Number)
  return daysByWeekday[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]
}
