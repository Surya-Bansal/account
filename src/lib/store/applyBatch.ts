import type { Activity, AllowedEmail, Budget, Category, Expense, Friendship, Group, GroupMember, ImportBatch, MerchantRule, PaymentMethod, Profile } from '../types'
import type { Snapshot, WriteBatch } from './types'
import { nowISO } from '../id'

function byKey<T>(key: (t: T) => string) {
  return (list: T[], incoming: T[] | undefined): T[] => {
    if (!incoming || incoming.length === 0) return list
    const index = new Map(incoming.map((t) => [key(t), t]))
    const merged = list.map((t) => index.get(key(t)) ?? t)
    const existing = new Set(list.map(key))
    for (const t of incoming) if (!existing.has(key(t))) merged.push(t)
    return merged
  }
}

const emailKey = (email: string | null | undefined): string => (email ?? '').trim().toLowerCase()

/** Applies a write batch to an in-memory snapshot — the mirror of `acct_bulk_write()` in SQL. */
export function applyBatch(snapshot: Snapshot, batch: WriteBatch): Snapshot {
  const groups = byKey<Group>((g) => g.id)
  const members = byKey<GroupMember>((m) => `${m.group_id}|${m.profile_id}`)
  const friendships = byKey<Friendship>((f) => `${f.profile_id}|${f.friend_id}`)
  const expenses = byKey<Expense>((e) => e.id)
  const activityById = byKey<Activity>((a) => a.id)
  const batches = byKey<ImportBatch>((b) => b.id)
  const rules = byKey<MerchantRule>((r) => r.key.toUpperCase())
  const paymentMethods = byKey<PaymentMethod>((m) => m.id)
  const budgets = byKey<Budget>((b) => b.category)
  const categories = byKey<Category>((c) => c.name)
  const allowedEmails = byKey<AllowedEmail>((a) => a.email)

  const removedMembers = new Set((batch.members_delete ?? []).map((m) => `${m.group_id}|${m.profile_id}`))
  const replacedShares = new Set(batch.shares_delete ?? [])
  const touchedShares = new Set((batch.shares_insert ?? []).map((s) => s.expense_id))
  const knownFingerprints = new Set(snapshot.statementTxns.map((t) => t.fingerprint))
  const removedRules = new Set(batch.rules_delete ?? [])
  const removedMethods = new Set(batch.payment_methods_delete ?? [])
  const removedBudgets = new Set(batch.budgets_delete ?? [])

  // People leaving and coming back, in the same order as the SQL: invitations first, then removal,
  // then bringing someone back.
  const withdrawn = new Set((batch.allowed_emails_delete ?? []).map(emailKey))
  const leaving = new Set(batch.people_remove ?? [])
  const returning = new Set(batch.people_restore ?? [])
  let allowed = allowedEmails(snapshot.allowedEmails.map((a) => ({ ...a, email: emailKey(a.email) })), batch.allowed_emails?.map((a) => ({ ...a, email: emailKey(a.email) }))).filter((a) => !withdrawn.has(a.email))
  for (const p of snapshot.profiles) {
    if (leaving.has(p.id) && p.email) allowed = allowed.filter((a) => emailKey(a.email) !== emailKey(p.email))
  }
  let profiles = byKey<Profile>((p) => p.id)(snapshot.profiles, batch.profiles)
  if (leaving.size > 0) {
    const now = nowISO()
    profiles = profiles.map((p) => (leaving.has(p.id) && !p.archived_at ? { ...p, archived_at: now } : p))
  }
  if (returning.size > 0) {
    // Someone with a login only comes back while their e-mail is on the sign-up list.
    profiles = profiles.map((p) => (returning.has(p.id) && p.archived_at && (p.user_id === null || allowed.some((a) => emailKey(a.email) === emailKey(p.email))) ? { ...p, archived_at: null } : p))
  }

  return {
    profiles,
    allowedEmails: allowed.sort((a, b) => a.email.localeCompare(b.email)),
    backups: snapshot.backups,
    groups: groups(snapshot.groups, batch.groups),
    members: members(
      snapshot.members.filter((m) => !removedMembers.has(`${m.group_id}|${m.profile_id}`) && !leaving.has(m.profile_id)),
      batch.members,
    ),
    friendships: friendships(snapshot.friendships, batch.friendships),
    // Edits arrive as full rows for the editable fields, merged onto the stored row.
    // A way of paying that was deleted leaves expenses in place, just without it.
    expenses: expenses(
      snapshot.expenses.map((e) => (e.payment_method_id && removedMethods.has(e.payment_method_id) ? { ...e, payment_method_id: null } : e)),
      [
        ...(batch.expenses_insert ?? []),
        ...(batch.expenses_update ?? []).map((patch) => ({ ...snapshot.expenses.find((e) => e.id === patch.id), ...patch })),
      ],
    ).sort((a, b) => (a.expense_date < b.expense_date ? 1 : a.expense_date > b.expense_date ? -1 : 0)),
    shares: [
      ...snapshot.shares.filter((s) => !replacedShares.has(s.expense_id) && !touchedShares.has(s.expense_id)),
      ...(batch.shares_insert ?? []),
    ],
    activity: activityById(snapshot.activity, batch.activity).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)),
    rules: rules(snapshot.rules.filter((r) => !removedRules.has(r.id)), batch.rules).sort((a, b) => a.key.localeCompare(b.key)),
    batches: batches(snapshot.batches, batch.batches).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)),
    statementTxns: [
      ...snapshot.statementTxns,
      ...(batch.statement_txns ?? []).filter((t) => !knownFingerprints.has(t.fingerprint)),
    ],
    paymentMethods: paymentMethods(snapshot.paymentMethods.filter((m) => !removedMethods.has(m.id)), batch.payment_methods).sort((a, b) => a.sort_order - b.sort_order),
    budgets: budgets(snapshot.budgets.filter((b) => !removedBudgets.has(b.category)), batch.budgets).sort((a, b) => a.category.localeCompare(b.category)),
    categories: categories(snapshot.categories, batch.categories).sort((a, b) => a.name.localeCompare(b.name)),
  }
}
