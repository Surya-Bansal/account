// Everything the Overview page shows: one month's spending, broken down by category and by the
// way it was paid, compared with the month before, plus the whole-year picture.

import type { Expense, ExpenseShare, PaymentMethod } from './types'
import { monthKey, pad, todayISO } from './dates'
import { toCents } from './money'
import { categoryDef, isKnownCategory } from './categories'

export type OverviewScope = { kind: 'all' } | { kind: 'group'; id: string } | { kind: 'friends' }

export type SharesOf = (expenseId: string) => ExpenseShare[]

/** Real spending only: a settle-up moves money between people, it is not spending. */
export function spending(expenses: Expense[]): Expense[] {
  return expenses.filter((e) => !e.is_payment && !e.deleted_at)
}

export function scopeExpenses(expenses: Expense[], scope: OverviewScope, meId: string | null, sharesOf: SharesOf): Expense[] {
  const live = spending(expenses)
  switch (scope.kind) {
    case 'group':
      return live.filter((e) => e.group_id === scope.id)
    case 'friends':
      return live.filter((e) => !e.group_id)
    default:
      // Everything: all groups, plus expenses kept outside groups that involve you.
      if (!meId) return live
      return live.filter((e) => e.group_id || sharesOf(e.id).some((s) => s.profile_id === meId))
  }
}

export function inMonth(expenses: Expense[], key: string): Expense[] {
  return expenses.filter((e) => monthKey(e.expense_date) === key)
}

/** "2026-12" → "2027-01"; months are counted on the calendar, never by 30-day steps. */
export function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split('-').map(Number)
  const d = new Date(y ?? 1970, ((m ?? 1) - 1) + delta, 1)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}

/** The keys of the last `count` months, oldest first. */
export function recentMonths(count: number, end = monthKey(todayISO())): string[] {
  return Array.from({ length: count }, (_, i) => shiftMonth(end, i - (count - 1)))
}

export function monthShortLabel(key: string): string {
  const [y, m] = key.split('-').map(Number)
  return new Date(y ?? 1970, (m ?? 1) - 1, 1).toLocaleDateString('en-CA', { month: 'short' })
}

export interface Slice {
  id: string
  label: string
  color: string
  cents: number
  count: number
}

function slices<T extends { amount: number }>(items: T[], idOf: (t: T) => string, labelOf: (t: T, id: string) => string, colorOf: (t: T, id: string) => string): Slice[] {
  const map = new Map<string, Slice>()
  for (const t of items) {
    const id = idOf(t)
    const cents = toCents(t.amount)
    const existing = map.get(id)
    if (existing) {
      existing.cents += cents
      existing.count += 1
    } else map.set(id, { id, label: labelOf(t, id), color: colorOf(t, id), cents, count: 1 })
  }
  return [...map.values()].sort((a, b) => b.cents - a.cents || a.label.localeCompare(b.label))
}

export const UNKNOWN_COLOR = '#94a3b8'
/** Label for expenses that were recorded without saying how they were paid. */
export const NO_METHOD = 'Not set'

export function byCategory(expenses: Expense[]): Slice[] {
  return slices(
    expenses,
    (e) => e.category || 'General',
    // A category the household has removed still counts: the money was spent under it.
    (_e, id) => (isKnownCategory(id) ? id : id || 'General'),
    (_e, id) => (isKnownCategory(id) ? categoryDef(id).color : UNKNOWN_COLOR),
  )
}

export function byPaymentMethod(expenses: Expense[], methods: PaymentMethod[]): Slice[] {
  const label = new Map(methods.map((m) => [m.id, m.label]))
  const color = new Map(methods.map((m) => [m.id, m.color]))
  return slices(
    expenses,
    (e) => e.payment_method_id ?? 'none',
    (_e, id) => label.get(id) ?? (id === 'none' ? NO_METHOD : 'Removed method'),
    (_e, id) => color.get(id) ?? UNKNOWN_COLOR,
  )
}

export interface MonthSummary {
  key: string
  label: string
  totalCents: number
  count: number
  /** The part of the month's spending that falls to you (what you owe on each expense). */
  myShareCents: number
  categories: Slice[]
  methods: Slice[]
}

export function summarizeMonth(key: string, monthExpenses: Expense[], meId: string | null, sharesOf: SharesOf, methods: PaymentMethod[]): MonthSummary {
  let total = 0
  let myShare = 0
  for (const e of monthExpenses) {
    total += toCents(e.amount)
    if (meId) {
      const mine = sharesOf(e.id).find((s) => s.profile_id === meId)
      if (mine) myShare += toCents(mine.owed)
    }
  }
  return { key, label: monthShortLabel(key), totalCents: total, count: monthExpenses.length, myShareCents: myShare, categories: byCategory(monthExpenses), methods: byPaymentMethod(monthExpenses, methods) }
}

export interface MonthComparison {
  previousCents: number
  diffCents: number
  /** Relative change, or null when there is nothing to compare against. */
  pct: number | null
  /** True when last month was only counted up to today's day (the month shown is still running). */
  samePoint: boolean
}

/**
 * Compares a month's spending with the month before it. For the month in progress last month is
 * only counted up to the same day, so mid-month figures are compared like for like.
 */
export function compareMonths(currentCents: number, previousMonthExpenses: Expense[], viewedKey: string, today = todayISO()): MonthComparison {
  const samePoint = viewedKey === monthKey(today)
  const throughDay = samePoint ? Number(today.slice(8)) || 31 : 31
  const previous = previousMonthExpenses.filter((e) => Number(e.expense_date.slice(8)) <= throughDay)
  const previousCents = previous.reduce((s, e) => s + toCents(e.amount), 0)
  return {
    previousCents,
    diffCents: currentCents - previousCents,
    pct: previousCents > 0 ? (currentCents - previousCents) / previousCents : null,
    samePoint,
  }
}

export interface CategoryComparison {
  category: string
  color: string
  nowCents: number
  beforeCents: number
  diffCents: number
}

/** Spending per category side by side for two months, biggest first. */
export function compareCategories(now: Expense[], before: Expense[]): CategoryComparison[] {
  const totals = (list: Expense[]) => {
    const map = new Map<string, number>()
    for (const e of list) {
      const category = e.category || 'General'
      map.set(category, (map.get(category) ?? 0) + toCents(e.amount))
    }
    return map
  }
  const nowMap = totals(now)
  const beforeMap = totals(before)
  const categories = new Set([...nowMap.keys(), ...beforeMap.keys()])
  return [...categories]
    .map((category) => {
      const nowCents = nowMap.get(category) ?? 0
      const beforeCents = beforeMap.get(category) ?? 0
      return { category, color: isKnownCategory(category) ? categoryDef(category).color : UNKNOWN_COLOR, nowCents, beforeCents, diffCents: nowCents - beforeCents }
    })
    .sort((a, b) => b.nowCents - a.nowCents || b.beforeCents - a.beforeCents)
}

export interface YearMonth {
  key: string
  label: string
  totalCents: number
  parts: Slice[]
}

export interface YearReview {
  year: number
  months: YearMonth[]
  totalCents: number
  categories: Slice[]
  /** The few categories that get their own colour in the chart; everything else is "Other". */
  legend: Slice[]
  topCategory: Slice | null
  topMethod: Slice | null
  biggestExpense: Expense | null
  averageMonthCents: number
  activeMonths: number
}

/** Monthly totals for one calendar year, each month split into the year's top categories. */
export function yearInReview(year: number, scoped: Expense[], methods: PaymentMethod[], top = 5): YearReview {
  const yearExpenses = scoped.filter((e) => e.expense_date.startsWith(`${year}-`))
  const categories = byCategory(yearExpenses)
  const topIds = new Set(categories.slice(0, top).map((c) => c.id))
  const months: YearMonth[] = Array.from({ length: 12 }, (_, i) => {
    const key = `${year}-${pad(i + 1)}`
    const list = inMonth(yearExpenses, key)
    const all = byCategory(list)
    const rest = all.filter((c) => !topIds.has(c.id))
    const parts = all.filter((c) => topIds.has(c.id))
    if (rest.length) parts.push({ id: 'other', label: 'Other', color: UNKNOWN_COLOR, cents: rest.reduce((s, c) => s + c.cents, 0), count: rest.reduce((s, c) => s + c.count, 0) })
    return { key, label: monthShortLabel(key), totalCents: list.reduce((s, e) => s + toCents(e.amount), 0), parts }
  })
  const active = months.filter((m) => m.totalCents > 0)
  return {
    year,
    months,
    totalCents: months.reduce((s, m) => s + m.totalCents, 0),
    categories,
    legend: [...categories.slice(0, top), ...(categories.length > top ? [{ id: 'other', label: 'Other', color: UNKNOWN_COLOR, cents: categories.slice(top).reduce((s, c) => s + c.cents, 0), count: 0 }] : [])],
    topCategory: categories[0] ?? null,
    topMethod: byPaymentMethod(yearExpenses, methods)[0] ?? null,
    biggestExpense: yearExpenses.reduce<Expense | null>((topSoFar, e) => (!topSoFar || toCents(e.amount) > toCents(topSoFar.amount) ? e : topSoFar), null),
    averageMonthCents: active.length ? Math.round(active.reduce((s, m) => s + m.totalCents, 0) / active.length) : 0,
    activeMonths: active.length,
  }
}

/** The largest purchases of a month, for a quick "where did it go" list. */
export function biggestExpenses(expenses: Expense[], limit = 5): Expense[] {
  return [...expenses].sort((a, b) => toCents(b.amount) - toCents(a.amount)).slice(0, limit)
}
