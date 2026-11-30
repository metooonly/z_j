export type SpreadsheetData = {
  sheets: string[]
  headers: string[]
  rows: string[][]
}

const MAX_WORKBOOK_SIZE = 25 * 1024 * 1024
const MAX_ROWS = 10_000

function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let value = ''
  let quoted = false

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        value += '"'
        index += 1
      } else if (character === '"') {
        quoted = false
      } else {
        value += character
      }
    } else if (character === '"' && value.length === 0) {
      quoted = true
    } else if (character === ',') {
      row.push(value)
      value = ''
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && text[index + 1] === '\n') index += 1
      row.push(value)
      if (row.some((cell) => cell.trim() !== '')) rows.push(row)
      row = []
      value = ''
    } else {
      value += character
    }
  }

  row.push(value)
  if (row.some((cell) => cell.trim() !== '')) rows.push(row)
  if (quoted) throw new Error('The CSV file contains an unfinished quoted value.')
  return rows
}

function normalizeRows(rows: string[][]): SpreadsheetData {
  const [headerRow = [], ...dataRows] = rows
  const nonEmptyRows = dataRows.filter((row) => row.some((value) => value.trim() !== ''))
  if (nonEmptyRows.length > MAX_ROWS) throw new Error(`Import is limited to ${MAX_ROWS.toLocaleString()} rows per worksheet.`)
  const headers = headerRow.map((value, index) => value.trim() || `Column ${index + 1}`)
  return {
    sheets: ['Sheet 1'],
    headers,
    rows: nonEmptyRows,
  }
}

export async function readSpreadsheet(file: File, requestedSheet?: string): Promise<SpreadsheetData> {
  if (file.size > MAX_WORKBOOK_SIZE) {
    throw new Error('The selected spreadsheet exceeds the 25 MB import limit.')
  }

  const extension = file.name.split('.').pop()?.toLowerCase()
  if (extension === 'csv') return normalizeRows(parseCsv(await file.text()))
  if (extension !== 'xlsx') throw new Error('Choose an .xlsx or .csv spreadsheet. Legacy .xls files are not supported.')

  const ExcelJS = (await import('exceljs')).default
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(await file.arrayBuffer())
  const sheets = workbook.worksheets.map((worksheet) => worksheet.name)
  const worksheet = workbook.getWorksheet(requestedSheet) ?? workbook.worksheets[0]
  if (!worksheet) throw new Error('The workbook does not contain any worksheets.')

  const rows: string[][] = []
  worksheet.eachRow((row) => {
    const values: string[] = []
    for (let column = 1; column <= worksheet.columnCount; column += 1) {
      values.push(row.getCell(column).text.trim())
    }
    rows.push(values)
  })

  const data = normalizeRows(rows)
  return { ...data, sheets }
}

export async function exportSpreadsheet(
  headers: string[],
  rows: Array<Array<string | number>>,
  fileName: string,
): Promise<void> {
  const ExcelJS = (await import('exceljs')).default
  const workbook = new ExcelJS.Workbook()
  const worksheet = workbook.addWorksheet('Records')
  worksheet.addRow(headers)
  worksheet.addRows(rows)
  worksheet.getRow(1).font = { bold: true }
  worksheet.views = [{ state: 'frozen', ySplit: 1 }]

  const buffer = await workbook.xlsx.writeBuffer()
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  URL.revokeObjectURL(url)
}
