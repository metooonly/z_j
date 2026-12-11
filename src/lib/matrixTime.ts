export function extractTimeRangeParts(value: string): [string, string] {
  const match = value.match(
    /(\d{1,2}(?:(?::|\.)\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?)\s*(?:-|–|—|\bto\b|\bhadi\b)\s*(\d{1,2}(?:(?::|\.)\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?)(?![A-Z0-9])/i,
  )
  return match ? [match[1].trim(), match[2].trim()] : ['', '']
}

export function inferMatrixTimeSlots(
  headers: string[],
  parseRange: (header: string) => [string, string],
): Array<[string, string]> {
  let previousEnd = -1
  return headers.map((header) => {
    const [startPart, endPart] = extractTimeRangeParts(header)
    if (!startPart || !endPart) return ['', '']
    let [startTime, endTime] = parseRange(header)
    if (!startTime || !endTime) return ['', '']
    let startMinutes = Number(startTime.slice(0, 2)) * 60 + Number(startTime.slice(3, 5))
    let endMinutes = Number(endTime.slice(0, 2)) * 60 + Number(endTime.slice(3, 5))
    const startHasMeridiem = /[ap]\.?m\.?/i.test(startPart)
    const endHasMeridiem = /[ap]\.?m\.?/i.test(endPart)

    if (!startHasMeridiem && previousEnd >= 0) {
      while (startMinutes < previousEnd && startMinutes < 12 * 60 && startMinutes + 12 * 60 < 24 * 60) {
        startMinutes += 12 * 60
      }
    }
    if (!endHasMeridiem) {
      while (endMinutes <= startMinutes && endMinutes < 12 * 60 && endMinutes + 12 * 60 <= 24 * 60) {
        endMinutes += 12 * 60
      }
    }
    if (endMinutes <= startMinutes || endMinutes > 24 * 60) return ['', '']
    previousEnd = endMinutes
    startTime = `${String(Math.floor(startMinutes / 60)).padStart(2, '0')}:${String(startMinutes % 60).padStart(2, '0')}`
    endTime = `${String(Math.floor(endMinutes / 60)).padStart(2, '0')}:${String(endMinutes % 60).padStart(2, '0')}`
    return [startTime, endTime]
  })
}
