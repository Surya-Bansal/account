// Monthly budgets per category, and how the current month is tracking against them.

import type { Budget, Expense } from './types'
import { toCents } from './money'

export interface BudgetStatus {
  category: string
  limitCents: number
  spentCents: number
  /** What is left; negative once the limit is passed. */
  remainingCents: number
  /** Share of the limit used, 0..1+ */
  used: number
  /** Where the month ends if spending keeps the pace it has so far (null once the month is over). */
  projectedCents: number | null
  state: 'ok' | 'warning' | 'over'
}

/**
 * @param monthExpenses this month's real spending (no settle-up payments)
 * @param progress how far through the month we are, 0..1; 1 for a finished month
 */
export function budgetStatuses(monthExpenses: Expense[], budgets: Budget[], progress: number): BudgetStatus[] {
  const spentBy = new Map<string, number>()
  for (const e of monthExpenses) {
    if (e.is_payment || e.deleted_at) continue
    spentBy.set(e.category, (spentBy.get(e.category) ?? 0) + toCents(e.amount))
  }
  return budgets
    .map((budget): BudgetStatus => {
      const limitCents = toCents(budget.monthly_amount)
      const spentCents = spentBy.get(budget.category) ?? 0
      const used = limitCents > 0 ? spentCents / limitCents : 0
      // In the first days of the month the pace says very little, so nothing is projected yet.
      const projectable = progress >= 0.1 && progress < 1
      const projectedCents = projectable ? Math.round(spentCents / progress) : null
      let state: BudgetStatus['state'] = 'ok'
      if (spentCents > limitCents) state = 'over'
      else if (projectedCents !== null && projectedCents > limitCents) state = 'warning'
      return { category: budget.category, limitCents, spentCents, remainingCents: limitCents - spentCents, used, projectedCents, state }
    })
    .sort((a, b) => b.used - a.used || a.category.localeCompare(b.category))
}

/** Categories from the standard list that do not have a budget yet, most used first. */
export function unbudgetedCategories(budgets: Budget[], usedCategories: string[], allCategories: string[]): string[] {
  const taken = new Set(budgets.map((b) => b.category))
  const rank = new Map(usedCategories.map((c, i) => [c, i]))
  return allCategories
    .filter((c) => !taken.has(c))
    .sort((a, b) => (rank.get(a) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b) ?? Number.MAX_SAFE_INTEGER) || a.localeCompare(b))
}
