import { describe, expect, it } from 'vitest'
import { detectDelimiter, parseCsv } from '../src/lib/import/csv'
import { parseAmountCents } from '../src/lib/import/amount'
import { parseDateString, inferDateOrder } from '../src/lib/import/dates'
import { YearResolver, findStatementPeriod } from '../src/lib/import/pdfLines'

describe('csv', () => {
  it('handles quoted fields, escaped quotes and embedded newlines', () => {
    const rows = parseCsv('Date,Description,Cost\r\n2026-01-05,"Market 3, 9 jun",48.15\n2026-01-06,"He said ""hi""\nnext line",1\n')
    expect(rows).toEqual([
      ['Date', 'Description', 'Cost'],
      ['2026-01-05', 'Market 3, 9 jun', '48.15'],
      ['2026-01-06', 'He said "hi"\nnext line', '1'],
    ])
  })

  it('detects the delimiter', () => {
    expect(detectDelimiter('Date;Description;Amount\n01/02/2026;Métro;12,50\n')).toBe(';')
    expect(detectDelimiter('Date\tDescription\tAmount\n')).toBe('\t')
    expect(detectDelimiter('"a,b",c\n')).toBe(',')
  })
})

describe('amounts', () => {
  it('parses the common print styles into signed cents', () => {
    expect(parseAmountCents('1,234.56')).toBe(123456)
    expect(parseAmountCents('$1,234.56')).toBe(123456)
    expect(parseAmountCents('(1,234.56)')).toBe(-123456)
    expect(parseAmountCents('-1,234.56')).toBe(-123456)
    expect(parseAmountCents('−75.00')).toBe(-7500)
    expect(parseAmountCents('75.00-')).toBe(-7500)
    expect(parseAmountCents('75.00CR')).toBe(-7500)
    expect(parseAmountCents('75.00 DR')).toBe(7500)
    expect(parseAmountCents('+12.34')).toBe(1234)
    expect(parseAmountCents('1 234,56')).toBe(123456)
    expect(parseAmountCents('2100.00')).toBe(210000)
    expect(parseAmountCents('-2100.00')).toBe(-210000)
    expect(parseAmountCents('')).toBeNull()
    expect(parseAmountCents('—')).toBeNull()
    expect(parseAmountCents('n/a')).toBeNull()
    expect(parseAmountCents(12.345)).toBe(1235)
  })
})

describe('dates', () => {
  const y = { order: 'auto' as const, defaultYear: 2026 }

  it('reads every layout a bank uses', () => {
    expect(parseDateString('2026-01-05', y)?.iso).toBe('2026-01-05')
    expect(parseDateString('2026/01/05', y)?.iso).toBe('2026-01-05')
    expect(parseDateString('05/01/2026', y)?.iso).toBe('2026-01-05')
    expect(parseDateString('25/01/2026', y)?.iso).toBe('2026-01-25')
    expect(parseDateString('01/25/2026', y)?.iso).toBe('2026-01-25')
    expect(parseDateString('5 Jan 2026', y)?.iso).toBe('2026-01-05')
    expect(parseDateString('05-Jan-2026', y)?.iso).toBe('2026-01-05')
    expect(parseDateString('Jan 05', y)?.iso).toBe('2026-01-05')
    expect(parseDateString('Jan. 5', y)?.iso).toBe('2026-01-05')
    expect(parseDateString('January 5, 2026', y)?.iso).toBe('2026-01-05')
    expect(parseDateString('Dec. 3, 2023', y)?.iso).toBe('2023-12-03')
    expect(parseDateString('05JAN26', y)?.iso).toBe('2026-01-05')
    expect(parseDateString('05JAN', y)?.iso).toBe('2026-01-05')
    expect(parseDateString('not a date', y)).toBeNull()
    expect(parseDateString('31/02/2026', y)).toBeNull()
  })

  it('flags ambiguous numeric dates and honours an explicit order', () => {
    expect(parseDateString('05/01/2026', y)?.numericAmbiguous).toBe(true)
    expect(parseDateString('25/01/2026', y)?.numericAmbiguous).toBe(false)
    expect(parseDateString('05/01/2026', { order: 'MDY', defaultYear: 2026 })?.iso).toBe('2026-05-01')
  })

  it('proves the order from the data when it can', () => {
    expect(inferDateOrder(['05/01/2026', '25/01/2026', '03/02/2026'])).toBe('DMY')
    expect(inferDateOrder(['05/01/2026', '01/25/2026'])).toBe('MDY')
    expect(inferDateOrder(['05/01/2026', '06/01/2026'])).toBeNull()
  })

  it('finds the statement period', () => {
    expect(findStatementPeriod('Statement period: Nov. 4, 2023 – Dec. 3, 2023')).toEqual({ start: new Date('2023-11-04T00:00:00Z'), end: new Date('2023-12-03T00:00:00Z') })
    expect(findStatementPeriod('From 2026-01-05 to 2026-02-04')).toEqual({ start: new Date('2026-01-05T00:00:00Z'), end: new Date('2026-02-04T00:00:00Z') })
    expect(findStatementPeriod('nothing here')).toBeNull()
  })

  it('resolves missing years inside a period that spans New Year', () => {
    const r = new YearResolver({ start: new Date('2025-11-04T00:00:00Z'), end: new Date('2026-01-03T00:00:00Z') })
    expect(r.resolve(10, 28)).toBe(2025) // Nov 28
    expect(r.resolve(0, 3)).toBe(2026) // Jan 3
  })

  it('rolls the year forward when months go backwards without a period', () => {
    const r = new YearResolver(null, new Date('2026-01-20'))
    expect(r.resolve(11, 28)).toBe(2025) // Dec 28
    expect(r.resolve(0, 3)).toBe(2026) // Jan 3
  })
})
