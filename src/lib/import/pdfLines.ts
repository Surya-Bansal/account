import { parseAmountCents } from './amount'
import { inferDateOrder, parseDateString, type DateOrder, type ParsedDate } from './dates'
import { majoritySign, type ExtractOptions, type ExtractResult } from './tabular'

/** One text item on a PDF line, with its horizontal position for column mapping. */
export interface PdfCell {
  text: string
  x: number
  w: number
}

export interface PdfTextLine {
  page: number
  y: number
  /** Items joined with single spaces; a tab marks a wide gap (a column boundary). */
  text: string
  cells: PdfCell[]
}

export type AmountColumnRole = 'debit' | 'credit' | 'amount' | 'balance'

export interface PdfLayout {
  columns: { role: AmountColumnRole; label: string; x: number }[]
  page: number
}

export interface PdfExtractResult extends ExtractResult {
  layout: PdfLayout | null
}

const MONTH =
  '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)'
const DATE = `(?:\\d{4}[-/]\\d{1,2}[-/]\\d{1,2}|\\d{1,2}[-/.]\\d{1,2}[-/.]\\d{2,4}|\\d{1,2}[- ]${MONTH}\\.?(?:[- ,]\\d{4})?|${MONTH}\\.?\\s+\\d{1,2}(?:,\\s?\\d{4})?|\\d{1,2}${MONTH}\\d{0,4})`
const AMT = `[-−+]?\\(?\\$?\\s?\\d[\\d,]*\\.\\d{2}\\)?[-−+]?(?:\\s?(?:CR|DR))?`
const DATED_LINE = new RegExp(`^(${DATE})(?:[\\t ]+(${DATE}))?[\\t ]+(.+?)[\\t ]+((?:${AMT}[\\t ]*){1,3})$`, 'i')
const AMOUNT_LINE = new RegExp(`^(.+?)[\\t ]+((?:${AMT}[\\t ]*){1,3})$`, 'i')
const AMOUNT_ANY = new RegExp(AMT, 'gi')
const AMOUNT_WHOLE = new RegExp(`^${AMT}$`, 'i')
const DATE_WHOLE = new RegExp(`^${DATE}$`, 'i')

const FOOTER_RE =
  /page \d+(\s*of\s*\d+)?|^\s*continued\b|statement period|account number|transit number|branch number|institution number|customer service|©|all rights reserved|registered trademark|^\s*(see overleaf|overleaf)\b/i

const TOTALS_RE =
  /^\s*(total|totals|subtotal|balance forward|balance brought forward|opening balance|closing balance|ending balance|previous balance|new balance|minimum payment|payment due|past due|credit limit|available credit|cash advance limit|finance charges?|new purchases|payments?\/credits?|payments? and credits?|interest charges?)\b/i

const CREDIT_LOOK_RE = /\b(PAYMENT|PMT|PYMT|REFUND|CREDIT|THANK YOU|REVERSAL|RETURN|DEPOSIT|RECEIVED|REWARDED)\b/i

const DAY_MS = 24 * 60 * 60 * 1000

interface Period {
  start: Date
  end: Date
}

/** Finds "Nov. 4, 2023 – Dec. 3, 2023" style ranges on the first page. */
export function findStatementPeriod(text: string): Period | null {
  const named = new RegExp(
    `(${MONTH})\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})\\s*(?:to|through|–|—|-)\\s*(${MONTH})\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})`,
    'i',
  ).exec(text)
  if (named) {
    const start = parseDateString(`${named[1]} ${named[2]} ${named[3]}`, { order: 'auto', defaultYear: 2000 })
    const end = parseDateString(`${named[4]} ${named[5]} ${named[6]}`, { order: 'auto', defaultYear: 2000 })
    if (start && end) return { start: new Date(`${start.iso}T00:00:00Z`), end: new Date(`${end.iso}T00:00:00Z`) }
  }
  const iso = /(\d{4}-\d{2}-\d{2})\s*(?:to|through|–|—|-)\s*(\d{4}-\d{2}-\d{2})/i.exec(text)
  if (iso) return { start: new Date(`${iso[1]}T00:00:00Z`), end: new Date(`${iso[2]}T00:00:00Z`) }
  return null
}

/** Works out the year for dates printed without one ("Jan 05"), using the statement period when present. */
export class YearResolver {
  private lastMonth = -1
  private lastYear = 0

  constructor(
    private readonly period: Period | null,
    private readonly today: Date = new Date(),
  ) {}

  resolve(month: number, day: number): number {
    if (this.period) {
      const start = this.period.start.getTime() - 10 * DAY_MS
      const end = this.period.end.getTime() + 10 * DAY_MS
      const endYear = this.period.end.getUTCFullYear()
      for (const y of [endYear - 1, endYear, endYear + 1]) {
        const t = Date.UTC(y, month, day)
        if (t >= start && t <= end) return y
      }
      return endYear
    }
    let year = this.today.getFullYear()
    if (new Date(this.today.getFullYear(), month, day).getTime() > this.today.getTime() + 15 * DAY_MS) year -= 1
    // Statements run chronologically, so a month going backwards means we crossed into a new year.
    if (this.lastMonth >= 0 && this.lastYear > 0 && month < this.lastMonth) year = this.lastYear + 1
    this.lastMonth = month
    this.lastYear = year
    return year
  }
}

function isHeaderLine(line: PdfTextLine): boolean {
  const t = line.text.replace(/\t/g, ' ')
  return (
    /\bdate\b/i.test(t) &&
    /\b(description|details|activity|transaction)\b/i.test(t) &&
    /\b(amount|debit|credit|withdraw|deposit|balance|purchase|payment|charge|\$)/i.test(t)
  )
}

function roleOfLabel(label: string): AmountColumnRole | null {
  const s = label.toLowerCase().replace(/[^a-z0-9]+/g, '')
  if (!s) return null
  if (/balance/.test(s)) return 'balance'
  if (/(withdraw|debit|moneyout|paidout|outflow|charge|purchase|advance)/.test(s)) return 'debit'
  if (/(credit(?!limit)|deposit|moneyin|paidin|inflow|payment)/.test(s)) return 'credit'
  if (/(amount|amt|value|total)/.test(s)) return 'amount'
  return null
}

/**
 * Locates the transaction table header and the x-position of every money column. When the
 * header is one glued-together run the columns still come back (x = -1) so their order is known.
 */
export function detectLayout(lines: PdfTextLine[]): PdfLayout | null {
  for (const line of lines.slice(0, 400)) {
    if (!isHeaderLine(line)) continue
    const columns: PdfLayout['columns'] = []
    const labels: { label: string; x: number }[] =
      line.cells.length > 1 ? line.cells.map((c) => ({ label: c.text.trim(), x: c.x + c.w / 2 })) : line.text.split(/\t|\s{2,}/).map((label) => ({ label: label.trim(), x: -1 }))
    for (const { label, x } of labels) {
      if (!label || DATE_WHOLE.test(label) || AMOUNT_WHOLE.test(label)) continue
      const role = roleOfLabel(label)
      if (role) columns.push({ role, label, x })
    }
    if (columns.length > 0) return { columns: columns.sort((a, b) => a.x - b.x), page: line.page }
  }
  return null
}

interface RowAmounts {
  debit: number | null
  credit: number | null
  /** signed; positive = money out */
  amount: number | null
  balance: number | null
}

const emptyRow = (): RowAmounts => ({ debit: null, credit: null, amount: null, balance: null })

function tailAmounts(tail: string): number[] {
  const out: number[] = []
  for (const m of tail.matchAll(AMOUNT_ANY)) {
    const cents = parseAmountCents(m[0])
    if (cents !== null) out.push(cents)
  }
  return out
}

/** Assigns a line's trailing numbers to statement columns using their x-positions. */
function mapByX(line: PdfTextLine, tail: string, layout: PdfLayout): RowAmounts | null {
  const amounts = tailAmounts(tail)
  const cells = line.cells.filter((c) => AMOUNT_WHOLE.test(c.text.trim()))
  if (cells.length !== amounts.length || cells.length === 0) return null
  const row = emptyRow()
  for (const cell of cells) {
    const center = cell.x + cell.w / 2
    let best = layout.columns[0]!
    let bestDist = Number.POSITIVE_INFINITY
    for (const col of layout.columns) {
      const dist = Math.abs(col.x - center)
      if (dist < bestDist) {
        best = col
        bestDist = dist
      }
    }
    const cents = parseAmountCents(cell.text) ?? 0
    if (best.role === 'balance') row.balance = cents
    else if (best.role === 'debit') row.debit = cents
    else if (best.role === 'credit') row.credit = cents
    else row.amount = cents
  }
  return row
}

type PairsMode = 'amount_balance' | 'debit_credit'

/** Fallback when numbers are glued to the description in one text run: use column order and signs. */
function mapByOrder(amounts: number[], layout: PdfLayout | null, description: string, pairsMode: PairsMode | null): RowAmounts {
  const row = emptyRow()
  const roles = layout?.columns.map((c) => c.role) ?? []
  const has = (r: AmountColumnRole) => roles.includes(r)
  const looksCredit = CREDIT_LOOK_RE.test(description)

  if (has('debit') && has('credit') && !has('amount')) {
    const last = amounts[amounts.length - 1]!
    if (has('balance') && amounts.length >= 2) row.balance = last
    const values = row.balance !== null ? amounts.slice(0, -1) : amounts
    for (const a of values) {
      if (a === 0) continue
      if (a < 0) row.credit = -a
      else if (looksCredit) row.credit = a
      else row.debit = a
    }
    return row
  }

  // Single amount column, optionally followed by a running balance.
  row.amount = amounts[0] ?? null
  if (amounts.length >= 2 && (has('balance') || pairsMode === 'amount_balance')) row.balance = amounts[amounts.length - 1]!
  if (layout === null && pairsMode === 'debit_credit') {
    row.amount = null
    if (amounts.length === 3) row.balance = amounts[2]!
    if (amounts[0]) {
      if (amounts[0]! < 0 || looksCredit) row.credit = Math.abs(amounts[0]!)
      else row.debit = Math.abs(amounts[0]!)
    } else if (amounts[1]) row.credit = Math.abs(amounts[1]!)
  }
  return row
}

/** Without a header, decide between (amount, balance) and (debit, credit) using the running balance. */
function detectPairsMode(drafts: DraftTxn[]): PairsMode {
  let consistent = 0
  let checked = 0
  for (let i = 1; i < drafts.length; i++) {
    const prev = drafts[i - 1]!.amounts
    const cur = drafts[i]!.amounts
    if (prev.length < 2 || cur.length < 2) continue
    const prevBalance = Math.abs(prev[prev.length - 1]!)
    const amount = Math.abs(cur[0]!)
    const balance = Math.abs(cur[cur.length - 1]!)
    checked++
    if (prevBalance - amount === balance || prevBalance + amount === balance) consistent++
  }
  return checked >= 2 && consistent / checked >= 0.6 ? 'amount_balance' : 'debit_credit'
}

interface DraftTxn {
  line: number
  page: number
  /** y of the last line that belongs to this draft, for wrap detection. */
  y: number
  dateRaw: string
  iso: string | null
  description: string
  /** Trailing numbers as printed (signed). */
  amounts: number[]
  /** Column assignment from x-positions, when the PDF exposed them. */
  mapped: RowAmounts | null
  raw: string
}

const clean = (s: string) => s.replace(/\t/g, ' ').replace(/\s{2,}/g, ' ').trim()

/** Turns positioned PDF text lines into candidate transactions. */
export function linesToTxns(lines: PdfTextLine[], opts: ExtractOptions): PdfExtractResult {
  const result: PdfExtractResult = {
    txns: [],
    skipped: [],
    warnings: [],
    signConvention: 'positive',
    signUncertain: false,
    datesUncertain: false,
    dateOrder: opts.dateOrder,
    layout: null,
  }
  if (lines.length === 0) return result

  const firstPage = lines.filter((l) => l.page === 1).slice(0, 250)
  const period = findStatementPeriod(firstPage.map((l) => l.text).join('\n'))
  const fallbackYear = period?.end.getUTCFullYear() ?? (opts.today ?? new Date()).getFullYear()
  const years = new YearResolver(period, opts.today ?? new Date())
  result.layout = detectLayout(lines)

  const drafts: DraftTxn[] = []
  let carried: { iso: string | null; dateRaw: string } | null = null
  let open: DraftTxn | null = null
  let lineNumber = 0

  // A date like 12/08 could be 8 December or 12 August. Look at every dated line up front: if any
  // of them proves day-first or month-first, the whole file is read that way.
  const order: DateOrder = opts.dateOrder === 'auto' ? (inferDateOrder(lines.flatMap((l) => DATED_LINE.exec(l.text.trim())?.slice(1, 2) ?? [])) ?? 'auto') : opts.dateOrder
  result.dateOrder = order

  /** Dates printed without a year get one from the statement period (which can roll over mid-statement). */
  const withYear = (parsed: ParsedDate): string => {
    if (!parsed.yearMissing) return parsed.iso
    const [mm, dd] = parsed.iso.slice(5).split('-').map(Number)
    const year = years.resolve(mm! - 1, dd!)
    return `${String(year).padStart(4, '0')}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`
  }

  const parseDated = (token: string): string | null => {
    const parsed = parseDateString(token, { order, defaultYear: fallbackYear })
    if (!parsed) return null
    if (parsed.numericAmbiguous) result.datesUncertain = true
    return withYear(parsed)
  }

  const push = (line: PdfTextLine, dateRaw: string, iso: string | null, description: string, tail: string): DraftTxn => {
    const draft: DraftTxn = {
      line: lineNumber,
      page: line.page,
      y: line.y,
      dateRaw,
      iso,
      description,
      amounts: tailAmounts(tail),
      mapped: result.layout ? mapByX(line, tail, result.layout) : null,
      raw: line.text.trim(),
    }
    drafts.push(draft)
    return draft
  }

  for (const line of lines) {
    lineNumber++
    const text = line.text.trim()
    if (!text || isHeaderLine(line) || FOOTER_RE.test(text)) continue

    const dated = DATED_LINE.exec(text)
    if (dated) {
      const iso = parseDated(dated[1]!)
      carried = { iso, dateRaw: dated[1]! }
      open = push(line, dated[1]!, iso, clean(dated[3]!), dated[4]!)
      continue
    }

    const amountOnly = AMOUNT_LINE.exec(text)
    if (amountOnly) {
      // Statements group same-day transactions under one printed date; a number without a
      // date is the next transaction that day. Totals rows look the same, hence the filter.
      if (!carried || TOTALS_RE.test(amountOnly[1]!)) continue
      open = push(line, carried.dateRaw, carried.iso, clean(amountOnly[1]!), amountOnly[2]!)
      continue
    }

    // Text only: a wrapped description continues the transaction directly above it.
    if (open && open.page === line.page && line.y - open.y <= 26 && text.length <= 120) {
      open.description = `${open.description} ${clean(text)}`
      open.y = line.y
      open.raw = `${open.raw} / ${text}`
    }
  }

  const pairsMode = result.layout ? null : detectPairsMode(drafts)
  for (const d of drafts) if (!d.mapped) d.mapped = mapByOrder(d.amounts, result.layout, d.description, pairsMode)

  if (opts.expenseSign !== 'auto') {
    result.signConvention = opts.expenseSign
  } else {
    const signed = drafts.filter((d) => d.mapped?.amount !== null && d.mapped?.amount !== undefined && d.mapped.amount !== 0)
    const detected = majoritySign(signed.map((d) => ({ description: d.description, cents: d.mapped!.amount! })))
    result.signConvention = detected.convention
    result.signUncertain = detected.uncertain
  }

  let prevBalance: number | null = null
  for (const d of drafts) {
    const row = d.mapped!
    let cents: number
    let explicit: boolean
    if (row.debit !== null || row.credit !== null) {
      cents = (row.debit ?? 0) >= (row.credit ?? 0) ? row.debit ?? 0 : -(row.credit ?? 0)
      explicit = true
    } else {
      cents = row.amount ?? 0
      explicit = false
    }
    if (cents === 0) {
      if (d.amounts.length > 0) result.skipped.push({ line: d.line, raw: d.raw, reason: 'No amount' })
      continue
    }
    // The running balance confirms direction wherever the columns left it ambiguous.
    if (row.balance !== null) {
      const abs = Math.abs(cents)
      if (prevBalance !== null) {
        if (prevBalance - abs === row.balance) cents = abs
        else if (prevBalance + abs === row.balance) cents = -abs
      }
      prevBalance = row.balance
    }
    const out = explicit ? cents > 0 : result.signConvention === 'positive' ? cents > 0 : cents < 0
    if (!d.description) {
      result.skipped.push({ line: d.line, raw: d.raw, reason: 'No description' })
      continue
    }
    result.txns.push({
      id: `L${d.line}`,
      line: d.line,
      date: d.iso,
      dateRaw: d.dateRaw,
      description: d.description,
      amount: Math.abs(cents),
      direction: out ? 'out' : 'in',
      raw: d.raw,
    })
  }
  return result
}

