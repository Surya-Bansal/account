import type { Expense, ExpenseShare } from './types'
import type { Snapshot } from './store/types'
import { BalanceGraph, netByPersonOver, simplifyDebts, type Transfer } from './balance'
import { expensesBetween, friendProfiles, groupExpenses } from './derive'

export type SharesOf = (expenseId: string) => ExpenseShare[]

export interface ScopeBalance {
  /** cents; positive = is owed */
  net: Map<string, number>
  transfers: Transfer[]
}

/** Pairwise balances: everyone owes exactly the person who paid, with no simplification. */
export function pairwiseBalance(expenses: Expense[], sharesOf: SharesOf): ScopeBalance {
  const graph = new BalanceGraph()
  for (const e of expenses) graph.addExpense(sharesOf(e.id))
  return { net: graph.netByPerson(), transfers: graph.settlements() }
}

/** Group balances with debt simplification: the fewest payments that settle everyone. */
export function simplifiedBalance(expenses: Expense[], sharesOf: SharesOf): ScopeBalance {
  const net = netByPersonOver(sharesOf, expenses.map((e) => e.id))
  return { net, transfers: simplifyDebts(net) }
}

/** Overall position across every group and friendship: paid − owed on everything you take part in. */
export function overallNetCents(expenses: Expense[], sharesOf: SharesOf, meId: string): number {
  return netByPersonOver(sharesOf, expenses.map((e) => e.id)).get(meId) ?? 0
}

/** Plain-English line for a person's net position. */
export function netLabel(cents: number): { text: string; tone: 'positive' | 'negative' | 'neutral' } {
  if (cents > 0) return { text: 'gets back', tone: 'positive' }
  if (cents < 0) return { text: 'owes', tone: 'negative' }
  return { text: 'settled up', tone: 'neutral' }
}

/**
 * Who you'd actually pay or be paid by, taking each group (simplified) and each friendship
 * (pairwise) on its own, so each account's balance is what you would actually pay or be paid.
 * Positive = they owe you.
 */
export function counterpartBalances(data: Snapshot, meId: string, sharesOf: SharesOf): Map<string, number> {
  const out = new Map<string, number>()
  const add = (id: string, cents: number) => out.set(id, (out.get(id) ?? 0) + cents)
  for (const g of data.groups) {
    if (g.archived_at) continue
    for (const t of simplifiedBalance(groupExpenses(data, g.id), sharesOf).transfers) {
      if (t.to === meId) add(t.from, t.amount)
      else if (t.from === meId) add(t.to, -t.amount)
    }
  }
  for (const friend of friendProfiles(data, meId, sharesOf)) {
    for (const t of pairwiseBalance(expensesBetween(data, sharesOf, meId, friend.id), sharesOf).transfers) {
      if (t.to === meId) add(t.from, t.amount)
      else if (t.from === meId) add(t.to, -t.amount)
    }
  }
  return out
}
