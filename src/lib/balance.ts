import type { ExpenseShare } from './types'
import { toCents } from './money'

/** A settlement: `from` should pay `amount` (cents) to `to`. */
export interface Transfer {
  from: string
  to: string
  amount: number
}

/**
 * Pairwise ledger of who owes whom. Add every expense of a scope (a group, a friendship,
 * everything) and read back the collapsed "X pays Y" list with `settlements()`.
 *
 * Each expense is settled on its own: people who are net receivers of that expense are owed
 * by the people who are net payers, matched largest-first. With a single payer this is simply
 * "everyone owes the payer".
 */
export class BalanceGraph {
  private ledger = new Map<string, Map<string, number>>()
  private people = new Set<string>()

  private bump(debtor: string, creditor: string, amount: number): void {
    if (debtor === creditor || amount <= 0) return
    let row = this.ledger.get(debtor)
    if (!row) {
      row = new Map()
      this.ledger.set(debtor, row)
    }
    row.set(creditor, (row.get(creditor) ?? 0) + amount)
  }

  addExpense(shares: readonly ExpenseShare[]): void {
    for (const s of shares) this.people.add(s.profile_id)
    const nets = shares
      .map((s) => ({ id: s.profile_id, net: toCents(s.paid) - toCents(s.owed) }))
      .filter((n) => n.net !== 0)
    const creditors = nets.filter((n) => n.net > 0).sort((a, b) => b.net - a.net)
    const debtors = nets.filter((n) => n.net < 0).sort((a, b) => a.net - b.net)
    let i = 0
    let j = 0
    while (i < debtors.length && j < creditors.length) {
      const debtor = debtors[i]!
      const creditor = creditors[j]!
      const amount = Math.min(-debtor.net, creditor.net)
      this.bump(debtor.id, creditor.id, amount)
      debtor.net += amount
      creditor.net -= amount
      if (debtor.net === 0) i++
      if (creditor.net === 0) j++
    }
  }

  /** Positive = `debtor` owes `creditor` this many cents. */
  between(debtor: string, creditor: string): number {
    return (this.ledger.get(debtor)?.get(creditor) ?? 0) - (this.ledger.get(creditor)?.get(debtor) ?? 0)
  }

  /** Collapsed, netted transfers with no zero or negative amounts. */
  settlements(): Transfer[] {
    const out: Transfer[] = []
    const seen = new Set<string>()
    for (const a of this.ledger.keys()) {
      for (const b of this.ledger.get(a)!.keys()) {
        const pair = [a, b].sort().join('|')
        if (seen.has(pair)) continue
        seen.add(pair)
        const diff = this.between(a, b)
        if (diff > 0) out.push({ from: a, to: b, amount: diff })
        else if (diff < 0) out.push({ from: b, to: a, amount: -diff })
      }
    }
    return out.sort((x, y) => y.amount - x.amount)
  }

  /** Net position per person for this scope: positive = is owed, negative = owes. Includes everyone at 0. */
  netByPerson(): Map<string, number> {
    const out = new Map<string, number>()
    for (const id of this.people) out.set(id, 0)
    for (const transfer of this.settlements()) {
      out.set(transfer.from, (out.get(transfer.from) ?? 0) - transfer.amount)
      out.set(transfer.to, (out.get(transfer.to) ?? 0) + transfer.amount)
    }
    return out
  }

  /** Everyone ever added to this graph. */
  participants(): string[] {
    return [...this.people]
  }
}

/**
 * Debt simplification for a whole group: nets everyone out first, then matches the biggest
 * debtor with the biggest creditor so a group of five can settle in a handful of payments.
 */
export function simplifyDebts(nets: Map<string, number>): Transfer[] {
  const debtors = [...nets.entries()].filter(([, v]) => v < 0).map(([id, v]) => ({ id, left: -v })).sort((a, b) => b.left - a.left)
  const creditors = [...nets.entries()].filter(([, v]) => v > 0).map(([id, v]) => ({ id, left: v })).sort((a, b) => b.left - a.left)
  const out: Transfer[] = []
  let i = 0
  let j = 0
  while (i < debtors.length && j < creditors.length) {
    const amount = Math.min(debtors[i]!.left, creditors[j]!.left)
    if (amount > 0) out.push({ from: debtors[i]!.id, to: creditors[j]!.id, amount })
    debtors[i]!.left -= amount
    creditors[j]!.left -= amount
    if (debtors[i]!.left === 0) i++
    if (creditors[j]!.left === 0) j++
  }
  return out.sort((a, b) => b.amount - a.amount)
}

/** Net position of every participant across a set of expenses: paid − owed, in cents. */
export function netByPersonOver(sharesOf: (expenseId: string) => ExpenseShare[] | undefined, expenseIds: string[]): Map<string, number> {
  const out = new Map<string, number>()
  for (const id of expenseIds) {
    for (const s of sharesOf(id) ?? []) {
      out.set(s.profile_id, (out.get(s.profile_id) ?? 0) + toCents(s.paid) - toCents(s.owed))
    }
  }
  return out
}

/** Total a person is owed / owes across many scopes: sum of each scope's simplified net. */
export function sumCents(values: Iterable<number>): number {
  let total = 0
  for (const v of values) total += v
  return total
}
