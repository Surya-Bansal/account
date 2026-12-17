// Finds regular bills and subscriptions in what has been recorded: the same description, charged
// about every month (or every few months / year). Nothing is stored for this — it is worked out
// from the expenses themselves each time.

import type { Expense } from './types'
import { parseISODate, toISODate } from './dates'
import { toCents } from './money'

export type Cadence = 'monthly' | 'every 2 months' | 'quarterly' | 'yearly'

export interface RecurringBill {
  /** Normalised description that groups the occurrences together. */
  key: string
  description: string
  category: string
  cadence: Cadence
  /** The usual charge: the median of every occurrence but the latest. */
  typicalCents: number
  latestCents: number
  lastDate: string
  /** When the next charge is expected. */
  nextDate: string
  occurrences: number
  /** What it works out to per month, so a yearly bill and a monthly one can be compared. */
  monthlyCostCents: number
  /** The latest charge was clearly off the usual amount. */
  unusual: 'higher' | 'lower' | null
  status: 'overdue' | 'due soon' | 'upcoming'
}

const DAY_MS = 24 * 60 * 60 * 1000
const MIN_OCCURRENCES = 3
const CADENCES: { id: Cadence; min: number; max: number; months: number }[] = [
  { id: 'monthly', min: 25, max: 38, months: 1 },
  { id: 'every 2 months', min: 52, max: 70, months: 2 },
  { id: 'quarterly', min: 80, max: 102, months: 3 },
  { id: 'yearly', min: 340, max: 400, months: 12 },
]
/** Days a charge may sit around its expected day; a gap may also be a whole multiple (a skipped month). */
const TOLERANCE = 8

/** "Hydro One #1234" → "hydro one": letters only, so billers that add reference numbers still group together. */
export function billKey(description: string): string {
  return description
    .toLowerCase()
    .replace(/[^a-z\u00c0-\u024f\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const lo = sorted[mid - 1] ?? 0
  const hi = sorted[mid] ?? 0
  return sorted.length % 2 ? hi : (lo + hi) / 2
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate()
}

/** The given day of the month, `months` after `from` (clipped when that month is shorter). */
function monthsAfter(from: Date, months: number, day: number): Date {
  const year = from.getFullYear()
  const month = from.getMonth() + months
  return new Date(year, month, Math.min(day, daysInMonth(year, month)))
}

export function detectRecurring(expenses: Expense[], today: string): RecurringBill[] {
  const groups = new Map<string, Expense[]>()
  for (const e of expenses) {
    if (e.is_payment || e.deleted_at || e.expense_date > today) continue
    const key = billKey(e.description)
    if (!key) continue
    const list = groups.get(key)
    if (list) list.push(e)
    else groups.set(key, [e])
  }

  const bills: RecurringBill[] = []
  for (const [key, list] of groups) {
    if (list.length < MIN_OCCURRENCES) continue
    const sorted = [...list].sort((a, b) => (a.expense_date < b.expense_date ? -1 : 1))
    const gaps: number[] = []
    for (let i = 1; i < sorted.length; i++) {
      gaps.push(Math.round((parseISODate(sorted[i]!.expense_date).getTime() - parseISODate(sorted[i - 1]!.expense_date).getTime()) / DAY_MS))
    }
    const typicalGap = median(gaps)
    const cadence = CADENCES.find((c) => typicalGap >= c.min && typicalGap <= c.max)
    // Weekly or irregular repeats (grocery runs, fuel) are habits, not bills.
    if (!cadence) continue
    const regular = gaps.filter((g) => {
      const times = Math.round(g / typicalGap)
      return times >= 1 && Math.abs(g - times * typicalGap) <= TOLERANCE
    })
    if (regular.length < Math.max(2, Math.ceil(gaps.length * 0.8))) continue

    const latest = sorted[sorted.length - 1]!
    const typicalCents = Math.round(median(sorted.slice(0, -1).map((e) => toCents(e.amount))))
    const latestCents = toCents(latest.amount)
    let unusual: RecurringBill['unusual'] = null
    const difference = latestCents - typicalCents
    if (typicalCents > 0 && difference >= 500 && latestCents / typicalCents >= 1.25) unusual = 'higher'
    else if (typicalCents > 0 && difference <= -500 && latestCents / typicalCents <= 0.75) unusual = 'lower'

    const last = parseISODate(latest.expense_date)
    // The usual day of the month, so one late payment does not move the expected date.
    const usualDay = Math.round(median(sorted.map((e) => Number(e.expense_date.slice(8)))))
    let next = monthsAfter(last, cadence.months, usualDay)
    if (next <= last) next = monthsAfter(last, cadence.months + 1, usualDay)
    const nextDate = toISODate(next)

    const daysAway = Math.round((next.getTime() - parseISODate(today).getTime()) / DAY_MS)
    const status: RecurringBill['status'] = daysAway < -3 ? 'overdue' : daysAway <= 7 ? 'due soon' : 'upcoming'

    bills.push({
      key,
      description: latest.description,
      category: latest.category,
      cadence: cadence.id,
      typicalCents,
      latestCents,
      lastDate: latest.expense_date,
      nextDate,
      occurrences: sorted.length,
      monthlyCostCents: Math.round(typicalCents / cadence.months),
      unusual,
      status,
    })
  }

  const rank: Record<RecurringBill['status'], number> = { overdue: 0, 'due soon': 1, upcoming: 2 }
  return bills.sort((a, b) => rank[a.status] - rank[b.status] || a.nextDate.localeCompare(b.nextDate) || a.description.localeCompare(b.description))
}
