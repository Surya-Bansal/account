import type { ExpenseShare, Profile } from './types'
import type { Snapshot } from './store/types'
import { toCents } from './money'

export type SharesIndex = Map<string, ExpenseShare[]>

export function indexShares(shares: ExpenseShare[]): SharesIndex {
  const map: SharesIndex = new Map()
  for (const s of shares) {
    const list = map.get(s.expense_id)
    if (list) list.push(s)
    else map.set(s.expense_id, [s])
  }
  return map
}

/** Expenses that are not deleted. */
export function liveExpenses(data: Snapshot): Snapshot['expenses'] {
  return data.expenses.filter((e) => !e.deleted_at)
}

/** People who have not been archived. */
export function liveProfiles(data: Snapshot): Profile[] {
  return data.profiles.filter((p) => !p.archived_at)
}

export function groupExpenses(data: Snapshot, groupId: string): Snapshot['expenses'] {
  return liveExpenses(data).filter((e) => e.group_id === groupId)
}

/** Non-group expenses that both people take part in. */
export function expensesBetween(data: Snapshot, sharesOf: (id: string) => ExpenseShare[], a: string, b: string): Snapshot['expenses'] {
  return liveExpenses(data).filter((e) => {
    if (e.group_id) return false
    const ids = sharesOf(e.id).map((s) => s.profile_id)
    return ids.includes(a) && ids.includes(b)
  })
}

/**
 * Who shows on the Friends list: people you are linked to as a friend, plus anyone you share a
 * non-group expense with. Signed-in household members count as friends too.
 */
export function friendProfiles(data: Snapshot, meId: string, sharesOf: (id: string) => ExpenseShare[]): Profile[] {
  const linked = new Set(data.friendships.filter((f) => f.profile_id === meId).map((f) => f.friend_id))
  for (const e of liveExpenses(data)) {
    if (e.group_id) continue
    const ids = sharesOf(e.id).map((s) => s.profile_id)
    if (ids.includes(meId)) for (const id of ids) if (id !== meId) linked.add(id)
  }
  return liveProfiles(data).filter((p) => linked.has(p.id)).sort((a, b) => a.name.localeCompare(b.name))
}

/** Everything you take part in. */
export function myExpenses(data: Snapshot, meId: string, sharesOf: (id: string) => ExpenseShare[]): Snapshot['expenses'] {
  return liveExpenses(data).filter((e) => sharesOf(e.id).some((s) => s.profile_id === meId))
}

export function participantIds(shares: ExpenseShare[]): string[] {
  return shares.map((s) => s.profile_id)
}

export function expenseTotalCents(expenses: { amount: number; is_payment: boolean }[]): number {
  return expenses.filter((e) => !e.is_payment).reduce((s, e) => s + toCents(e.amount), 0)
}

/** Signed cents a person is out of pocket on one expense: paid − owed. */
export function netFor(shares: ExpenseShare[], profileId: string): number {
  const s = shares.find((x) => x.profile_id === profileId)
  return s ? toCents(s.paid) - toCents(s.owed) : 0
}
