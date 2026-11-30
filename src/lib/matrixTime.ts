export function inferMatrixTimeSlots(
  headers: string[],
  parseRange: (header: string) => [string, string],
): Array<[string, string]> {
  let previousEnd = -1
  return headers.map((header) => {
    let [startTime, endTime] = parseRange(header)
    if (!startTime || !endTime) return ['', '']
    let startMinutes = Number(startTime.slice(0, 2)) * 60 + Number(startTime.slice(3, 5))
    let endMinutes = Number(endTime.slice(0, 2)) * 60 + Number(endTime.slice(3, 5))
    const parts = header.split(/\s*(?:-|–|—|to)\s*/i)
    if (parts.length < 2) return ['', '']
    const startHasMeridiem = /\b(?:a\.?m\.?|p\.?m\.?)\b/i.test(parts[0])
    const endHasMeridiem = /\b(?:a\.?m\.?|p\.?m\.?)\b/i.test(parts[1])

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
