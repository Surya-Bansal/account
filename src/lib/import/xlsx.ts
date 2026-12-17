import * as XLSX from 'xlsx'
import { toISODate } from '../dates'

/** Excel date cells arrive as Date objects; numbers keep their full precision. */
export function cellToString(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return toISODate(value)
  if (typeof value === 'number' && Number.isFinite(value)) return Number.isInteger(value) ? String(value) : value.toFixed(2)
  return String(value ?? '').trim()
}

/** Reads the first non-empty worksheet of an .xlsx/.xls/.csv workbook into a string grid. */
export function rowsFromWorkbook(data: ArrayBuffer): string[][] {
  const workbook = XLSX.read(data, { type: 'array', cellDates: true })
  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name]
    if (!sheet) continue
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: '' })
    const rows = matrix
      .map((r) => r.map(cellToString))
      .map((r) => {
        const copy = r.slice()
        while (copy.length && copy[copy.length - 1] === '') copy.pop()
        return copy
      })
      .filter((r) => r.some((c) => c !== ''))
    if (rows.length > 0) return rows
  }
  return []
}
