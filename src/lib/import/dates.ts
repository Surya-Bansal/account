/** Turns whatever a bank writes for a date into ISO YYYY-MM-DD. */
export type DateOrder = 'DMY' | 'MDY' | 'auto'

export interface ParsedDate {
  iso: string
  /** The bank printed no year ("Jan 05") and we had to work it out. */
  yearMissing: boolean
  /** Numeric date like 05/01 whose order could not be proven from the text alone. */
  numericAmbiguous: boolean
}

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
  january: 0, february: 1, march: 2, april: 3, june: 5, july: 6, august: 7, september: 8, october: 10, november: 10, december: 11,
  sept: 8,
}

const MONTH_RE = '[A-Za-z]{3,9}'

function monthIndex(token: string | undefined): number | null {
  if (!token) return null
  const m = MONTHS[token.toLowerCase().slice(0, 9)]
  return m === undefined ? null : m
}

function build(year: number, month: number, day: number, yearMissing: boolean, numericAmbiguous: boolean): ParsedDate | null {
  if (month < 0 || month > 11 || day < 1 || day > 31) return null
  const date = new Date(year, month, day)
  if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) return null
  const iso = `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  return { iso, yearMissing, numericAmbiguous }
}

function expandYear(year: string | undefined): { year: number; missing: boolean } {
  if (!year) return { year: 0, missing: true }
  const n = Number(year)
  return { year: year.length <= 2 ? 2000 + n : n, missing: false }
}

/**
 * Accepts: 2026-01-05, 05/01/2026, 1/5/26, 05-Jan-2026, Jan 05, Jan. 5, 2026, 5 January 2026, 05JAN.
 * For day/month numeric dates the `order` decides; "auto" only resolves when one number is > 12.
 */
export function parseDateString(raw: string, opts: { order: DateOrder; defaultYear: number }): ParsedDate | null {
  const s = raw.trim().replace(/\s+/g, ' ')
  if (!s) return null

  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s)
  if (m) return build(Number(m[1]), Number(m[2]) - 1, Number(m[3]), false, false)

  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(s) ?? /^(\d{1,2})[-/.](\d{1,2})$/.exec(s)
  if (m) {
    const a = Number(m[1])
    const b = Number(m[2])
    const { year: rawYear, missing } = expandYear(m[3])
    let dayFirst: boolean
    let ambiguous = false
    if (opts.order === 'DMY') dayFirst = true
    else if (opts.order === 'MDY') dayFirst = false
    else if (a > 12) dayFirst = true
    else if (b > 12) dayFirst = false
    else {
      // Neither proves it. Canadian banks overwhelmingly print day-first, so assume that and flag it.
      dayFirst = true
      ambiguous = true
    }
    const year = missing ? opts.defaultYear : rawYear
    return build(year, (dayFirst ? b : a) - 1, dayFirst ? a : b, missing, ambiguous)
  }

  m = new RegExp(`^(${MONTH_RE})\\.?\\s+(\\d{1,2})(?:,?\\s*(\\d{4}))?$`).exec(s)
  if (m) {
    const month = monthIndex(m[1])
    if (month === null) return null
    const { year, missing } = expandYear(m[3])
    return build(missing ? opts.defaultYear : year, month, Number(m[2]), missing, false)
  }

  m = new RegExp(`^(\\d{1,2})[- ](${MONTH_RE})\\.?(?:[- ,]+(\\d{4}))?$`).exec(s)
  if (m) {
    const month = monthIndex(m[2])
    if (month === null) return null
    const { year, missing } = expandYear(m[3])
    return build(missing ? opts.defaultYear : year, month, Number(m[1]), missing, false)
  }

  // 05JAN26 / 05JAN — no separators at all.
  m = new RegExp(`^(\\d{1,2})(${MONTH_RE})(\\d{2,4})?$`).exec(s)
  if (m) {
    const month = monthIndex(m[2])
    if (month === null) return null
    const { year, missing } = expandYear(m[3])
    return build(missing ? opts.defaultYear : year, month, Number(m[1]), missing, false)
  }

  return null
}

/** Looks at every numeric date in a file: returns the order only when the data proves it. */
export function inferDateOrder(samples: string[]): DateOrder | null {
  let sawDayFirst = false
  let sawMonthFirst = false
  for (const s of samples) {
    const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(s.trim())
    if (!m) continue
    const a = Number(m[1])
    const b = Number(m[2])
    if (a > 12) sawDayFirst = true
    else if (b > 12) sawMonthFirst = true
  }
  if (sawDayFirst && !sawMonthFirst) return 'DMY'
  if (sawMonthFirst && !sawDayFirst) return 'MDY'
  return null
}
