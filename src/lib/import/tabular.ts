import { parseAmountCents } from './amount'
import { inferDateOrder, parseDateString, type DateOrder } from './dates'

export type ColumnRole = 'date' | 'date2' | 'description' | 'debit' | 'credit' | 'amount' | 'balance'

export interface TableColumns {
  headerRow: number | null
  date: number | null
  /** A second date column such as "Posting Date"; only used to better recognise date columns. */
  date2: number | null
  descriptions: number[]
  debit: number | null
  credit: number | null
  amount: number | null
  balance: number | null
}

/** What a person picks when the file is ambiguous. "auto" lets the data decide. */
export type ExpenseSign = 'auto' | 'positive' | 'negative'

export interface ExtractOptions {
  expenseSign: ExpenseSign
  dateOrder: DateOrder
  /** PDF statements print the date once for a run of same-day transactions. */
  carryForwardDate?: boolean
  defaultYear?: number
  /** Injected by tests so year inference does not depend on the wall clock. */
  today?: Date
}

export interface ExtractedTxn {
  /** Stable within a parse: the source line/row number. */
  id: string
  line: number
  date: string | null
  dateRaw: string
  description: string
  /** cents, never negative */
  amount: number
  direction: 'out' | 'in'
  raw: string
}

export interface SkippedLine {
  line: number
  raw: string
  reason: string
}

export interface ExtractResult {
  txns: ExtractedTxn[]
  skipped: SkippedLine[]
  warnings: string[]
  /** The convention applied to single signed amount columns. */
  signConvention: 'positive' | 'negative'
  /** The data did not make the sign obvious, so the user may want to flip it. */
  signUncertain: boolean
  /** Some numeric dates could be read either way. */
  datesUncertain: boolean
  dateOrder: DateOrder
}

/** Classifies a header label such as "Transaction Date" or "Withdrawals". */
export function classifyLabel(label: string): ColumnRole | null {
  const s = label.toLowerCase().replace(/[^a-z0-9]+/g, '')
  if (!s) return null
  if (/balance/.test(s)) return 'balance'
  if (/date|dt$/.test(s)) {
    if (/(posting|posted|postdt|value|process|effective|booking)/.test(s)) return 'date2'
    return 'date'
  }
  if (/category|type|status|reference|^refno|cheque|^checkno|^cardno|currency|^id$|^no$/.test(s)) return null
  if (/(withdraw|debit|moneyout|paidout|outflow|charge|purchase|advance)/.test(s)) return 'debit'
  if (/(credit(?!limit)|deposit|moneyin|paidin|inflow)/.test(s) || /^payments?$/.test(s)) return 'credit'
  if (/(amount|amt|^value$|^total$)/.test(s)) return 'amount'
  if (/(description|memo|payee|detail|narrative|transaction|merchant|particular|name)/.test(s)) return 'description'
  return null
}

const looksLikeDate = (v: string) => !!parseDateString(v, { order: 'auto', defaultYear: 2000 })
const looksLikeAmount = (v: string) => {
  const s = v.replace(/[^0-9.,\-−()$ ]/g, '').trim()
  return s !== '' && parseAmountCents(s) !== null && /\d/.test(s)
}

/** Guesses column roles from the data itself when the file has no header row. */
export function inferColumns(rows: string[][]): TableColumns {
  const sample = rows.slice(0, 200)
  const width = sample.reduce((w, r) => Math.max(w, r.length), 0)
  const stats = Array.from({ length: width }, (_, c) => {
    let dates = 0
    let amounts = 0
    let chars = 0
    let filled = 0
    for (const r of sample) {
      const v = (r[c] ?? '').trim()
      if (!v) continue
      filled++
      if (looksLikeDate(v)) dates++
      else if (looksLikeAmount(v)) amounts++
      else chars += v.length
    }
    return { c, dates, amounts, chars, filled, dateFrac: filled ? dates / filled : 0, amountFrac: filled ? amounts / filled : 0 }
  })

  const dateCol = stats.filter((s) => s.dateFrac > 0.6).sort((a, b) => b.dateFrac - a.dateFrac)[0]?.c ?? null
  const numeric = stats.filter((s) => s.amountFrac > 0.6 && s.c !== dateCol)
  let debit: number | null = null
  let credit: number | null = null
  let amount: number | null = null
  let balance: number | null = null
  if (numeric.length === 1) amount = numeric[0]!.c
  else if (numeric.length >= 2) {
    // Several money columns: work out whether they overlap (amount + balance) or never do (debit / credit).
    const [a, b] = numeric
    let both = 0
    let either = 0
    for (const r of sample) {
      const va = (r[a!.c] ?? '').trim() !== ''
      const vb = (r[b!.c] ?? '').trim() !== ''
      if (va && vb) both++
      if (va || vb) either++
    }
    if (either > 0 && both / either < 0.1) {
      debit = a!.c
      credit = b!.c
      balance = numeric[2]?.c ?? null
    } else {
      amount = a!.c
      balance = b!.c
    }
  }
  const descCol = stats
    .filter((s) => s.c !== dateCol && s.amountFrac < 0.6 && s.filled > 0)
    .sort((x, y) => y.chars - x.chars)[0]?.c
  return { headerRow: null, date: dateCol, date2: null, descriptions: descCol === null || descCol === undefined ? [] : [descCol], debit, credit, amount, balance }
}

/** Finds the header row and maps its labels to roles. Falls back to inference for headerless files. */
export function detectTableColumns(rows: string[][]): TableColumns {
  let best: { row: number; score: number; cols: TableColumns } | null = null
  const limit = Math.min(rows.length, 30)
  for (let r = 0; r < limit; r++) {
    const row = rows[r]!
    const roles = row.map((cell) => classifyLabel(cell))
    const has = (role: ColumnRole) => roles.includes(role)
    const hasDate = has('date') || has('date2')
    const hasMoney = has('debit') || has('credit') || has('amount')
    if (!hasDate || !hasMoney) continue
    const score = roles.filter((x): x is ColumnRole => x !== null).length + (has('description') ? 2 : 0) + (has('date') ? 1 : 0)
    if (!best || score > best.score) {
      const pick = (role: ColumnRole) => roles.indexOf(role)
      best = {
        row: r,
        score,
        cols: {
          headerRow: r,
          date: pick('date') >= 0 ? pick('date') : pick('date2'),
          date2: pick('date2'),
          descriptions: roles.map((x, i) => (x === 'description' ? i : -1)).filter((i) => i >= 0),
          debit: pick('debit') >= 0 ? pick('debit') : null,
          credit: pick('credit') >= 0 ? pick('credit') : null,
          amount: pick('amount') >= 0 ? pick('amount') : null,
          balance: pick('balance') >= 0 ? pick('balance') : null,
        },
      }
    }
  }
  if (best) return best.cols
  return inferColumns(rows)
}

const SUMMARY_RE =
  /^(opening|closing|ending|beginning|starting|previous|brought forward|carried forward|balance forward|statement balance|current balance|available balance|last statement|minimum payment|payment due|new balance|previous balance|balance( forward| carried)?|total|subtotal)\b|balance\s*(forward|brought|carried)|^page \d|page \d+ of \d+|continued|^\s*(overleaf)\b/i

const INCOME_RE =
  /\b(payroll|salary|pay ?cheque|paycheck|direct deposit|deposit|interest (credit|paid|earned|income)|cash ?back|income|tax (credit|refund|return)|gst\/hst credit|cctb|ccb|child (tax )?benefit|oas|cpp|ei (refund|benefit)|credit payment|refund|rebate|reversal|reversal of|returned|chargeback|payment received|thank you|interac e-?transfer (received|recvd|in|deposit)|e-?transfer received)\b/i

/** Should this line be treated as a non-expense by default? Returns the reason, or null. */
export function defaultIgnoreReason(description: string): string | null {
  const d = description.toUpperCase()
  if (/\b(PAYMENT|PMT|PYMT)\s+(RECEIVED|ACCEPTED|POSTED)\b/.test(d) || /THANK YOU( FOR YOUR PAYMENT)?/.test(d)) return 'Card payment'
  if (/\b(VISA|MASTERCARD|MC|AMEX|AMERICAN EXPRESS|CREDIT CARD|CREDIT LINE|LOC)\b[\w\s*#.-]*\b(PAYMENT|PMT|PYMT)\b/.test(d)) return 'Card / credit payment'
  if (/\b(PAYMENT|PMT|PYMT)\b[\w\s*#.-]*\b(VISA|MASTERCARD|AMEX|AMERICAN EXPRESS|CREDIT CARD|CREDIT LINE)\b/.test(d)) return 'Card / credit payment'
  if (/\b(PREAUTHORIZED|PRE-AUTHORIZED|PRE-AUTH)\s+(DEBIT|PAYMENT)\b/.test(d) && /\b(VISA|MASTERCARD|MC|AMEX|CARD|CREDIT LINE|LOAN)\b/.test(d)) return 'Card / credit payment'
  if (/\b(TRANSFER|XFER|TRSF)\b/.test(d) && !/\b(E-?TRANSFER|INTERAC)\b/.test(d)) return 'Transfer between accounts'
  if (/\b(NSF|INSUFFICIENT FUNDS|SERVICE CHARGE|BANK FEE|ACCOUNT FEE|MONTHLY FEE|PAPER FEE|STATEMENT FEE|OVERDRAFT FEE|ADMIN FEE|CHEQUE FEE|FEE FOR CHEQUE|INTEREST CHARGE|INTEREST ADJUSTMENT|PASSBOOK FEE)\b/.test(d)) return 'Bank fee or interest'
  return null
}

export function majoritySign(values: { description: string; cents: number }[]): { convention: 'positive' | 'negative'; uncertain: boolean } {
  const income = values.filter((v) => INCOME_RE.test(v.description) && v.cents !== 0)
  if (income.length > 0) {
    const positive = income.filter((v) => v.cents > 0).length
    const negative = income.filter((v) => v.cents < 0).length
    // Deposits and refunds are money in, so whichever sign they carry is "in".
    if (positive > 0 && negative === 0) return { convention: 'negative', uncertain: false }
    if (negative > 0 && positive === 0) return { convention: 'positive', uncertain: false }
  }
  const pos = values.filter((v) => v.cents > 0).length
  const neg = values.filter((v) => v.cents < 0).length
  const total = pos + neg
  if (total === 0) return { convention: 'positive', uncertain: false }
  // Statements list far more charges than credits, so the majority sign is the expense sign.
  const minority = Math.min(pos, neg) / total
  return pos >= neg ? { convention: 'positive', uncertain: minority > 0.05 } : { convention: 'negative', uncertain: minority > 0.05 }
}

/** Reads transactions out of a CSV/Excel table once the columns are known. */
export function extractFromTable(rows: string[][], cols: TableColumns, opts: ExtractOptions): ExtractResult {
  const result: ExtractResult = {
    txns: [],
    skipped: [],
    warnings: [],
    signConvention: 'positive',
    signUncertain: false,
    datesUncertain: false,
    dateOrder: opts.dateOrder,
  }
  const start = (cols.headerRow ?? -1) + 1
  // Every day/month/year date (to prove the order) and the ones that could go either way.
  const numericDates: string[] = []
  const ambiguousDates: string[] = []

  interface Candidate {
    line: number
    raw: string
    dateRaw: string
    parsed: ReturnType<typeof parseDateString>
    description: string
    /** signed; positive = out */
    cents: number
    explicitDirection: boolean
  }
  const candidates: Candidate[] = []
  const signedValues: { description: string; cents: number }[] = []

  for (let r = start; r < rows.length; r++) {
    const row = rows[r]!
    const raw = row.filter((c) => c !== '').join('  |  ')
    if (!raw) continue
    const description = cols.descriptions.map((c) => (row[c] ?? '').trim()).filter((c) => c !== '').join(' ')
    const dateRaw = cols.date === null ? '' : (row[cols.date] ?? '').trim()
    const parsed = dateRaw ? parseDateString(dateRaw, { order: opts.dateOrder, defaultYear: opts.defaultYear ?? (opts.today ?? new Date()).getFullYear() }) : null
    if (dateRaw && /^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(dateRaw)) numericDates.push(dateRaw)
    if (dateRaw && parsed?.numericAmbiguous) ambiguousDates.push(dateRaw)

    let cents = 0
    let explicitDirection = false
    if (cols.debit !== null || cols.credit !== null) {
      const debit = cols.debit === null ? 0 : Math.abs(parseAmountCents(row[cols.debit]) ?? 0)
      const credit = cols.credit === null ? 0 : Math.abs(parseAmountCents(row[cols.credit]) ?? 0)
      cents = debit >= credit ? debit : -credit
      explicitDirection = true
    } else if (cols.amount !== null) {
      cents = parseAmountCents(row[cols.amount]) ?? 0
    }

    // Rows with neither money nor a description are just padding.
    if (cents === 0 && !description) continue
    // "Opening balance", "Total new purchases"… are never transactions, dated or not, with or without an amount.
    if (SUMMARY_RE.test(description) && (!parsed || /balance/i.test(description) || cents === 0)) {
      result.skipped.push({ line: r + 1, raw, reason: 'Summary line' })
      continue
    }
    if (cents === 0) {
      result.skipped.push({ line: r + 1, raw, reason: 'No amount' })
      continue
    }
    if (!description) {
      result.skipped.push({ line: r + 1, raw, reason: 'No description' })
      continue
    }
    if (!parsed && dateRaw === '' && cols.date !== null && !opts.carryForwardDate) {
      result.skipped.push({ line: r + 1, raw, reason: 'No date' })
      continue
    }
    if (!explicitDirection) signedValues.push({ description, cents })
    candidates.push({ line: r + 1, raw, dateRaw, parsed, description, cents, explicitDirection })
  }

  if (opts.expenseSign === 'positive') result.signConvention = 'positive'
  else if (opts.expenseSign === 'negative') result.signConvention = 'negative'
  else {
    const detected = majoritySign(signedValues)
    result.signConvention = detected.convention
    result.signUncertain = detected.uncertain
  }
  const proven: DateOrder = opts.dateOrder === 'auto' ? (inferDateOrder(numericDates) ?? 'auto') : opts.dateOrder
  result.dateOrder = proven
  // Some dates could still be read either way, and nothing in the file proves which.
  result.datesUncertain = ambiguousDates.length > 0 && proven === 'auto'
  if (ambiguousDates.length > 0 && proven !== 'auto') {
    for (const c of candidates) if (c.dateRaw) c.parsed = parseDateString(c.dateRaw, { order: proven, defaultYear: opts.defaultYear ?? (opts.today ?? new Date()).getFullYear() })
  }

  let carried: string | null = null
  for (const c of candidates) {
    const date = c.parsed?.iso ?? (opts.carryForwardDate ? carried : null)
    if (c.parsed?.iso) carried = c.parsed.iso
    const out = c.explicitDirection ? c.cents > 0 : result.signConvention === 'positive' ? c.cents > 0 : c.cents < 0
    result.txns.push({
      id: `L${c.line}`,
      line: c.line,
      date,
      dateRaw: c.dateRaw,
      description: c.description,
      amount: Math.abs(c.cents),
      direction: out ? 'out' : 'in',
      raw: c.raw,
    })
  }
  return result
}
