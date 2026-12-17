// Search and filters over all expenses.

import type { Expense } from './types'
import { toCents } from './money'

export type SearchSort = 'date' | 'oldest' | 'amount' | 'largest' | 'description'

export interface SearchFilters {
  q: string
  category: string | null
  /** An id from the payment methods list, or 'none' for expenses recorded without one. */
  methodId: string | null
  /** A group id, or 'none' for expenses kept outside groups. */
  group: string | null
  payerId: string | null
  from: string | null
  to: string | null
  minCents: number | null
  maxCents: number | null
  /** y = with a receipt, n = without. */
  receipt: 'y' | 'n' | null
  /** Settle-up payments are left out unless asked for. */
  includePayments: boolean
  sort: SearchSort
}

export const DEFAULT_FILTERS: SearchFilters = {
  q: '',
  category: null,
  methodId: null,
  group: null,
  payerId: null,
  from: null,
  to: null,
  minCents: null,
  maxCents: null,
  receipt: null,
  includePayments: false,
  sort: 'date',
}

export interface ParsedQuery {
  /** What is left to match against descriptions, after the shortcuts were taken out. */
  text: string
  /** Lower-case category names or beginnings of one, from `#word`. */
  categories: string[]
  minCents: number | null
  maxCents: number | null
}

const AMOUNT = /^(\d[\d,]*(?:\.\d{1,2})?)$/
const money = (digits: string): number | null => (AMOUNT.test(digits) ? Math.round(Number(digits.replace(/,/g, '')) * 100) : null)

/** Understands plain words plus a few shortcuts: `>100` and `<50` for amounts, `#groceries` for a category. */
export function parseQuery(q: string): ParsedQuery {
  const words: string[] = []
  const categories: string[] = []
  let minCents: number | null = null
  let maxCents: number | null = null
  for (const raw of q.trim().split(/\s+/)) {
    const token = raw.toLowerCase()
    if (token.startsWith('#') && token.length > 1) categories.push(token.slice(1))
    else if (token.startsWith('>=')) minCents = money(token.slice(2)) ?? minCents
    else if (token.startsWith('<=')) maxCents = money(token.slice(2)) ?? maxCents
    else if (token.startsWith('>')) minCents = money(token.slice(1)) ?? minCents
    else if (token.startsWith('<')) maxCents = money(token.slice(1)) ?? maxCents
    else if (token) words.push(token)
  }
  return { text: words.join(' '), categories, minCents, maxCents }
}

const wordsOf = (s: string): string[] => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/** True when each typed word starts one of the entry's words (or sits inside the text as a whole). */
function wordsMatch(terms: string[], haystack: string): boolean {
  if (terms.length === 0) return true
  const words = wordsOf(haystack)
  return terms.every((t) => words.some((w) => w.startsWith(t)) || haystack.includes(t))
}

/**
 * @param extraText more text an expense should be findable by (group name, who paid, how).
 * @param categoryName turns a `#shortcut` into a category name, e.g. "groceries" → "Groceries".
 */
export function searchExpenses(
  expenses: Expense[],
  filters: SearchFilters,
  extraText: (e: Expense) => string = () => '',
  categoryName: (term: string) => string | null = () => null,
): Expense[] {
  const parsed = parseQuery(filters.q)
  const terms = wordsOf(parsed.text)
  const categories = [...new Set(parsed.categories.map(categoryName).filter((c): c is string => !!c))]
  const min = filters.minCents ?? parsed.minCents
  const max = filters.maxCents ?? parsed.maxCents

  const out = expenses.filter((e) => {
    if (e.deleted_at) return false
    if (e.is_payment && !filters.includePayments) return false
    if (filters.category && e.category !== filters.category) return false
    if (categories.length && !categories.includes(e.category)) return false
    if (filters.methodId === 'none' ? e.payment_method_id !== null : filters.methodId && e.payment_method_id !== filters.methodId) return false
    if (filters.group === 'none' ? e.group_id !== null : filters.group && e.group_id !== filters.group) return false
    if (filters.payerId && e.payer_profile_id !== filters.payerId) return false
    if (filters.from && e.expense_date < filters.from) return false
    if (filters.to && e.expense_date > filters.to) return false
    const cents = toCents(e.amount)
    if (min !== null && cents < min) return false
    if (max !== null && cents > max) return false
    if (filters.receipt && (filters.receipt === 'y') !== !!e.receipt_path) return false
    if (!wordsMatch(terms, `${e.description} ${e.notes ?? ''} ${e.category} ${extraText(e)}`)) return false
    return true
  })

  const byAmount = (a: Expense, b: Expense) => toCents(a.amount) - toCents(b.amount)
  const byDate = (a: Expense, b: Expense) => (a.expense_date < b.expense_date ? 1 : a.expense_date > b.expense_date ? -1 : 0)
  switch (filters.sort) {
    case 'oldest':
      return out.sort((a, b) => -byDate(a, b) || byAmount(a, b))
    case 'amount':
      return out.sort(byAmount)
    case 'largest':
      return out.sort((a, b) => -byAmount(a, b))
    case 'description':
      return out.sort((a, b) => a.description.localeCompare(b.description) || byDate(a, b))
    default:
      return out.sort(byDate)
  }
}

/** The active filters that narrow things down, for the "n filters" badge and the clear button. */
export function activeFilterCount(filters: SearchFilters): number {
  let n = 0
  if (filters.category) n += 1
  if (filters.methodId) n += 1
  if (filters.group) n += 1
  if (filters.payerId) n += 1
  if (filters.from || filters.to) n += 1
  if (filters.minCents !== null || filters.maxCents !== null) n += 1
  if (filters.receipt) n += 1
  if (filters.includePayments) n += 1
  return n
}
