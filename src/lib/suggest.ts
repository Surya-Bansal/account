// Suggestions while typing a description: what was entered last time for the same thing
// (category, amount, way of paying), ranked by how well it matches and how often it is used.

import type { Expense } from './types'
import { todayISO } from './dates'
import { toCents } from './money'

export interface Suggestion {
  description: string
  category: string
  amountCents: number
  payment_method_id: string | null
  /** How many times this exact entry has been used. */
  count: number
  lastDate: string
}

const DAY_MS = 24 * 60 * 60 * 1000

const norm = (s: string): string => s.toLowerCase().trim().replace(/\s+/g, ' ')

function daysAgo(date: string, today: string): number {
  return Math.max(0, Math.round((Date.parse(today) - Date.parse(date)) / DAY_MS))
}

/** Recent real expenses, newest first. */
function historyOf(expenses: Expense[]): Expense[] {
  return expenses
    .filter((e) => !e.is_payment && !e.deleted_at && e.description.trim())
    .sort((a, b) => (a.expense_date < b.expense_date ? 1 : a.expense_date > b.expense_date ? -1 : 0))
}

/** One entry per distinct description (case and spacing aside), carrying what was last used with it. */
function groupByDescription(history: Expense[]): Suggestion[] {
  const map = new Map<string, Suggestion>()
  for (const e of history) {
    const key = norm(e.description)
    const existing = map.get(key)
    if (existing) existing.count += 1
    else map.set(key, { description: e.description.trim(), category: e.category, amountCents: toCents(e.amount), payment_method_id: e.payment_method_id, count: 1, lastDate: e.expense_date })
  }
  return [...map.values()]
}

/** How well a saved entry matches what has been typed: 0 means it does not. */
function matchScore(text: string, candidate: string): number {
  if (candidate === text) return 100
  if (candidate.startsWith(text)) return 60
  // Every typed word starts a word of the entry, in any order ("no fr" matches "No Frills #453").
  const typed = text.split(' ').filter(Boolean)
  const words = candidate.split(' ')
  if (typed.length > 0 && typed.every((t) => words.some((w) => w.startsWith(t)))) return 40
  if (candidate.includes(text)) return 25
  return 0
}

/** 1 for something used today, about half after three months, near zero after a year. */
function recency(lastDate: string, today: string): number {
  return Math.exp(-daysAgo(lastDate, today) / 120)
}

/** Up to `limit` entries matching what has been typed; the most used recent ones when nothing is typed yet. */
export function suggestEntries(text: string, expenses: Expense[], limit = 4, today = todayISO()): Suggestion[] {
  const groups = groupByDescription(historyOf(expenses))
  const q = norm(text)
  const ranked = groups.map((g) => {
    const match = q ? matchScore(q, norm(g.description)) : 0
    if (q && match === 0) return null
    const popularity = Math.log(1 + g.count)
    return { g, score: q ? match + popularity + recency(g.lastDate, today) : popularity + 1.5 * recency(g.lastDate, today) }
  })
  return ranked
    .filter((r): r is { g: Suggestion; score: number } => r !== null)
    .sort((a, b) => b.score - a.score || a.g.description.localeCompare(b.g.description))
    .slice(0, limit)
    .map((r) => r.g)
}

/** The most recent expense with exactly this description, to pre-fill its category, amount and way of paying. */
export function lastEntryFor(text: string, expenses: Expense[]): Expense | null {
  const q = norm(text)
  if (!q) return null
  return historyOf(expenses).find((e) => norm(e.description) === q) ?? null
}
