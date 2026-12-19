import type { Profile } from '../types'
import type { ExpenseInput } from '../store/types'
import { normalizeCategory } from '../categories'
import { newId } from '../id'
import { parseAmountCents } from './amount'
import { parseDateString } from './dates'
import { diceSimilarity, normalizeDescriptor } from './normalize'

/**
 * A CSV export of shared expenses prints one column per member holding their *net* for that
 * expense (what they paid minus what they owe). This module rebuilds exact paid/owed amounts from it.
 *
 *   Beach house, Rent, 1000.00, CAD, -500.00, 500.00
 *   → Sam paid 1000; Alex owes 500, Sam owes 500.
 */
export interface ExportRow {
  line: number
  date: string | null
  dateRaw: string
  description: string
  categoryRaw: string
  category: string
  categoryMatched: boolean
  /** cents */
  amount: number
  currency: string
  nets: { column: string; cents: number }[]
  isPayment: boolean
  issue: string | null
  raw: string
}

export interface ExpenseExportParse {
  currency: string
  personColumns: string[]
  rows: ExportRow[]
  totalBalance: { column: string; cents: number }[] | null
  skipped: number
  warnings: string[]
}

/** Columns that follow the member columns in a full account export. */
const META_COLUMNS = new Set(
  (
    'repayments notes receipt deleted created by updated at updated by deleted at deleted by created at id group id group name ' +
    'expense id expense url link source comments original currency original cost transaction count balance cost currency date description category'
  ).split(' '),
)

export function parseExpenseExport(rows: string[][]): ExpenseExportParse {
  let headerIndex = -1
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const cells = rows[i]!.map((c) => c.trim().toLowerCase())
    if (cells.includes('date') && cells.includes('description') && cells.includes('cost')) {
      headerIndex = i
      break
    }
  }
  if (headerIndex === -1) {
    throw new Error('This does not look like an expense export — no "Date, Description, Cost" header row was found.')
  }

  const header = rows[headerIndex]!.map((c) => c.trim())
  const col = (name: string) => header.findIndex((h) => h.toLowerCase() === name)
  const iDate = col('date')
  const iDesc = col('description')
  const iCat = col('category')
  const iCost = col('cost')
  const iCur = col('currency')
  const firstPerson = (iCur >= 0 ? iCur : iCost) + 1
  const personColumns = header.slice(firstPerson).filter((h) => h && !META_COLUMNS.has(h.toLowerCase()))

  const result: ExpenseExportParse = { currency: 'CAD', personColumns, rows: [], totalBalance: null, skipped: 0, warnings: [] }
  if (personColumns.length === 0) result.warnings.push('No member columns were found after "Currency".')

  for (let r = headerIndex + 1; r < rows.length; r++) {
    const row = rows[r]!
    const description = (row[iDesc] ?? '').trim()
    const dateRaw = (row[iDate] ?? '').trim()
    const costRaw = (row[iCost] ?? '').trim()
    const raw = row.filter((c) => c !== '').join('  |  ')
    if (!description && !costRaw) {
      result.skipped++
      continue
    }

    const nets = personColumns.map((_column, i) => ({ column: personColumns[i]!, cents: parseAmountCents(row[firstPerson + i]) ?? 0 }))
    const present = personColumns.map((_column, i) => (row[firstPerson + i] ?? '').trim() !== '')
    const involved = nets.filter((_, i) => present[i])

    if (!costRaw) {
      if (/total\s*balance/i.test(description)) {
        result.totalBalance = involved
      } else {
        result.skipped++
      }
      continue
    }

    const currencyRaw = (row[iCur] ?? '').trim().toUpperCase()
    if (currencyRaw && currencyRaw.length === 3) result.currency = currencyRaw
    const amount = Math.abs(parseAmountCents(costRaw) ?? 0)
    const categoryRaw = (row[iCat] ?? '').trim()
    const isPayment = isSettlement(categoryRaw, description)
    const { category, matched } = normalizeCategory(isPayment ? 'Payment' : categoryRaw)
    const date = dateRaw ? parseDateString(dateRaw, { order: 'auto', defaultYear: 2000 })?.iso ?? null : null
    const issueParts: string[] = []
    if (!date) issueParts.push('Unreadable date')
    if (amount === 0) issueParts.push('Zero amount')
    if (involved.length === 0) issueParts.push('No member has an amount')
    const netSum = involved.reduce((s, n) => s + n.cents, 0)
    // Rounding in the export can leave a cent; anything larger means the row is inconsistent.
    if (Math.abs(netSum) > 2) issueParts.push(`Amounts are off by $${(Math.abs(netSum) / 100).toFixed(2)}`)
    if (!matched) issueParts.push(`Unknown category "${categoryRaw}" — filed as ${category}`)

    result.rows.push({
      line: r + 1,
      date,
      dateRaw,
      description,
      categoryRaw,
      category,
      categoryMatched: matched,
      amount,
      currency: result.currency,
      nets: involved,
      isPayment,
      issue: issueParts.length ? issueParts.join('; ') : null,
      raw,
    })
  }
  return result
}

/**
 * Rows that only move money between people, so they are not spending: filed under "Payment", or a
 * settle-up that was typed up as an expense ("Settle all balances") to square a group.
 */
export function isSettlement(categoryRaw: string, description: string): boolean {
  return categoryRaw.trim().toLowerCase() === 'payment' || /^\s*settle\s+(?:all\s+)?(?:up\b|balances?\b)/i.test(description)
}

export interface ParticipantDraft {
  column: string
  profile_id: string
  /** dollars */
  paid: number
  /** dollars */
  owed: number
}

export interface ExportDraft {
  payerProfileId: string | null
  participants: ParticipantDraft[]
  issue: string | null
}

/**
 * Turns one export row into paid/owed per person. The payer is whoever's net is highest
 * (they fronted the money and get it back); everyone else owes what their negative net says.
 * The payer's own share is whatever is left, so the shares always add up to the cost exactly.
 */
export function buildExportShares(row: ExportRow, mapping: Record<string, string>, opts: { defaultPayerProfileId: string }): ExportDraft {
  const mapped = row.nets.filter((n) => mapping[n.column])
  if (mapped.length === 0) return { payerProfileId: null, participants: [], issue: 'None of this row’s members are mapped' }
  let payer = mapped.reduce((best, n) => (n.cents > best.cents ? n : best), mapped[0]!)
  if (payer.cents <= 0) payer = mapped.find((n) => mapping[n.column] === opts.defaultPayerProfileId) ?? mapped[0]!

  let othersOwed = 0
  const participants: ParticipantDraft[] = []
  for (const n of mapped) {
    if (n === payer) continue
    const owed = Math.max(0, -n.cents)
    othersOwed += owed
    participants.push({ column: n.column, profile_id: mapping[n.column]!, paid: 0, owed: owed / 100 })
  }
  const payerOwed = row.amount - othersOwed
  const issue = payerOwed < 0 ? 'Members owe more than the cost; clipped to the cost' : null
  participants.unshift({ column: payer.column, profile_id: mapping[payer.column]!, paid: row.amount / 100, owed: Math.max(0, payerOwed) / 100 })
  return { payerProfileId: mapping[payer.column]!, participants, issue }
}

/**
 * An export describes a payment as "<display name> paid <display name>" ("Alex R. paid Sam").
 * Those display names needn't match the column headers, so who paid comes from the signs of the
 * amounts; the text is then rebuilt with the names used here. A typed note that doesn't read as
 * "X paid Y" is left alone.
 */
export function paymentDescription(row: ExportRow, mapping: Record<string, string>, nameOf: (profileId: string) => string | undefined): string {
  if (!row.isPayment || !/^.+?\s+paid\s+.+$/i.test(row.description.trim())) return row.description
  const mapped = row.nets.filter((n) => mapping[n.column])
  const payer = mapped.filter((n) => n.cents > 0)
  const receiver = mapped.filter((n) => n.cents < 0)
  if (payer.length !== 1 || receiver.length !== 1) return row.description
  const from = nameOf(mapping[payer[0]!.column]!)
  const to = nameOf(mapping[receiver[0]!.column]!)
  return from && to ? `${from} paid ${to}` : row.description
}

/** Who paid, going by the export's own amounts: the member with the largest positive net fronted the money. Null when nobody's is. */
export function payerFromExport(row: ExportRow, mapping: Record<string, string>): string | null {
  let best: { cents: number; id: string } | null = null
  for (const n of row.nets) {
    const id = mapping[n.column]
    if (!id || n.cents <= 0) continue
    if (!best || n.cents > best.cents) best = { cents: n.cents, id }
  }
  return best?.id ?? null
}

export interface HouseholdRow {
  row: ExportRow
  /** The one person on the expense: whoever paid it, who also bears all of it. */
  payerProfileId: string
  /** The file does not say who paid (nobody's amount is positive), so the payer was assumed. */
  assumed: boolean
}

export interface HouseholdPlan {
  rows: HouseholdRow[]
  /** Payments and settle-ups in the file. They only move money between people, so they are left out. */
  leftOut: number
  /** Expenses that cannot come in, because nobody on them is matched to a person here. */
  unmapped: number
  /** cents */
  total: number
  paidBy: { profile_id: string; cents: number; count: number }[]
  byCategory: Map<string, number>
}

/**
 * A household's own history: every expense once, belonging to whoever paid it — one person on
 * each, so nothing is split and nobody owes anybody. Who owes whom is kept only for people you
 * settle up with; a home's spending is simply the home's.
 */
export function planHousehold(
  parsed: ExpenseExportParse,
  mapping: Record<string, string>,
  opts: { alwaysMe: boolean; meId: string | null; fallbackPayerProfileId: string | null },
): HouseholdPlan {
  const plan: HouseholdPlan = { rows: [], leftOut: 0, unmapped: 0, total: 0, paidBy: [], byCategory: new Map() }
  for (const row of parsed.rows) {
    if (row.isPayment) {
      plan.leftOut++
      continue
    }
    const read = opts.alwaysMe ? null : payerFromExport(row, mapping)
    const payerProfileId = opts.alwaysMe ? opts.meId : (read ?? opts.fallbackPayerProfileId)
    if (!payerProfileId) {
      plan.unmapped++
      continue
    }
    plan.rows.push({ row, payerProfileId, assumed: !opts.alwaysMe && !read })
    plan.total += row.amount
    const paid = plan.paidBy.find((p) => p.profile_id === payerProfileId)
    if (paid) {
      paid.cents += row.amount
      paid.count++
    } else plan.paidBy.push({ profile_id: payerProfileId, cents: row.amount, count: 1 })
    plan.byCategory.set(row.category, (plan.byCategory.get(row.category) ?? 0) + row.amount)
  }
  plan.paidBy.sort((a, b) => b.cents - a.cents)
  return plan
}

/** What had to be assumed about an expense before it comes in. */
export function householdNotes(item: HouseholdRow, nameOf: (profileId: string) => string | undefined): string[] {
  const { row } = item
  const notes: string[] = []
  if (item.assumed) notes.push(`The file does not say who paid; recorded as paid by ${nameOf(item.payerProfileId) ?? 'the person chosen above'}`)
  if (!row.date) notes.push('No readable date; today is used')
  if (row.amount === 0) notes.push('Zero amount')
  if (!row.categoryMatched) notes.push(`Unknown category "${row.categoryRaw}" — filed as ${row.category}`)
  return notes
}

/** Imports carry the real date, so the activity feed shows when an expense happened. */
const importedAt = (row: ExportRow, now: string): string => (row.date ? new Date(`${row.date}T12:00:00`).toISOString() : now)

/** The household plan as rows to save: each expense with the one person on it who paid — and bears — all of it. */
export function householdExpenses(plan: HouseholdPlan, opts: { groupId: string; batchId: string; today: string; now: string }): ExpenseInput[] {
  return plan.rows.map((item) => ({
    new_id: newId(),
    group_id: opts.groupId,
    description: item.row.description,
    amountCents: item.row.amount,
    currency: item.row.currency,
    category: item.row.category,
    date: item.row.date ?? opts.today,
    participants: [item.payerProfileId],
    payers: [{ profile_id: item.payerProfileId, amount: item.row.amount }],
    method: 'equal',
    is_payment: false,
    source: 'csv_import',
    import_batch_id: opts.batchId,
    created_at: importedAt(item.row, opts.now),
  }))
}

/** The whole file as rows to save, with who paid and who owes what exactly as the file has it. */
export function sharedExpenses(
  parsed: ExpenseExportParse,
  mapping: Record<string, string>,
  opts: { groupId: string; batchId: string; defaultPayerProfileId: string; nameOf: (profileId: string) => string | undefined; today: string; now: string },
): ExpenseInput[] {
  return parsed.rows.flatMap((row) => {
    const draft = buildExportShares(row, mapping, { defaultPayerProfileId: opts.defaultPayerProfileId })
    // Rows with nobody matched are not imported.
    if (!draft.payerProfileId) return []
    return [
      {
        new_id: newId(),
        group_id: opts.groupId,
        description: paymentDescription(row, mapping, opts.nameOf),
        amountCents: row.amount,
        currency: row.currency,
        category: row.category,
        date: row.date ?? opts.today,
        participants: draft.participants.map((p) => p.profile_id),
        payers: [{ profile_id: draft.payerProfileId, amount: row.amount }],
        method: 'exact',
        values: Object.fromEntries(draft.participants.map((p) => [p.profile_id, Math.round(p.owed * 100)])),
        is_payment: row.isPayment,
        source: 'csv_import',
        import_batch_id: opts.batchId,
        created_at: importedAt(row, opts.now),
      },
    ]
  })
}

/** Best profile for a column header like "Alex Reed" or "Sandra". */
export function guessProfileForColumn(column: string, profiles: Profile[]): { profile: Profile; score: number } | null {
  const c = normalizeDescriptor(column)
  const key = c.key.toLowerCase()
  if (!key) return null
  let best: { profile: Profile; score: number } | null = null
  for (const profile of profiles) {
    const p = normalizeDescriptor(profile.name)
    const pkey = p.key.toLowerCase()
    if (!pkey) continue
    let score = 0
    if (pkey === key) score = 1
    else if (p.full.toLowerCase().includes(key) || c.full.toLowerCase().includes(pkey)) score = 0.8
    else if (diceSimilarity(pkey, key) >= 0.75) score = 0.6
    // Nicknames: "Sana" is a subsequence of "Sandra". Only a weak guess; the user confirms it.
    else if (pkey.length >= 4 && key.length > pkey.length && isSubsequence(pkey, key)) score = 0.55
    if (score > 0 && (!best || score > best.score)) best = { profile, score }
  }
  return best
}

function isSubsequence(needle: string, haystack: string): boolean {
  let i = 0
  for (const ch of haystack) {
    if (ch === needle[i]) i++
    if (i === needle.length) return true
  }
  return needle.length === 0
}
