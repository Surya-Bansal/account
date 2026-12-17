import type { Activity, ActivityKind, Expense, ExpenseShare } from './types'
import { formatMoney, toCents } from './money'
import { newId, nowISO } from './id'

export interface ActivityInput {
  kind: ActivityKind
  actor: string | null
  group_id?: string | null
  expense_id?: string | null
  target?: string | null
  detail?: Record<string, unknown>
  at?: string
}

export function makeActivity(input: ActivityInput): Activity {
  return {
    id: newId(),
    kind: input.kind,
    actor_profile_id: input.actor,
    group_id: input.group_id ?? null,
    expense_id: input.expense_id ?? null,
    target_profile_id: input.target ?? null,
    detail: input.detail ?? null,
    created_at: input.at ?? nowISO(),
  }
}

function fmt(n: number, currency: string) {
  return formatMoney(toCents(n), currency)
}

/**
 * Human-readable list of what changed on an expense, used by the activity feed.
 * Returns [] when nothing meaningful differs.
 */
export function describeExpenseChanges(before: Expense, after: Expense, beforeShares: ExpenseShare[], afterShares: ExpenseShare[]): string[] {
  const changes: string[] = []
  if (before.description !== after.description) changes.push(`description: "${before.description}" → "${after.description}"`)
  if (toCents(before.amount) !== toCents(after.amount)) {
    changes.push(`amount: ${fmt(before.amount, before.currency)} → ${fmt(after.amount, after.currency)}`)
  }
  if (before.category !== after.category && !after.is_payment) changes.push(`category: ${before.category} → ${after.category}`)
  if (before.expense_date !== after.expense_date) changes.push(`date: ${before.expense_date} → ${after.expense_date}`)
  if (before.payer_profile_id !== after.payer_profile_id) changes.push('payer changed')
  if (before.payment_method_id !== after.payment_method_id) changes.push('how it was paid changed')
  if (before.receipt_path !== after.receipt_path) changes.push(after.receipt_path ? 'receipt attached' : 'receipt removed')

  const key = (s: ExpenseShare) => s.profile_id
  const beforeMap = new Map(beforeShares.map((s) => [key(s), s]))
  const afterMap = new Map(afterShares.map((s) => [key(s), s]))
  const ids = new Set([...beforeMap.keys(), ...afterMap.keys()])
  for (const id of ids) {
    const b = beforeMap.get(id)
    const a = afterMap.get(id)
    if (!b || !a) {
      changes.push('split participants changed')
      break
    }
    if (toCents(b.owed) !== toCents(a.owed) || toCents(b.paid) !== toCents(a.paid)) {
      changes.push('split changed')
      break
    }
  }
  return changes
}
