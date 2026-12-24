import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { ActivityKind, AllowedEmail, BackupInfo, BackupKind, Budget, Category, Expense, ExpenseShare, Group, GroupMember, ImportBatch, MerchantRule, PaymentKind, PaymentMethod, Profile, StatementTxn } from '../types'
import { buildShares, validateSplit, type SplitInput } from '../split'
import { describeExpenseChanges, makeActivity } from '../activity'
import { ALWAYS_THERE, PAYMENT_CATEGORY, builtInName, categoryNameProblem, isCategory, setHouseholdCategories, type CategoryIconName } from '../categories'
import { fromCents } from '../money'
import { newId, nowISO } from '../id'
import { todayISO } from '../dates'
import { indexShares } from '../derive'
import { INVITES_UNAVAILABLE, emailKey, emailProblem } from '../people'
import { backupFileName, isBackupDue, parseBackupFile, saveFile } from '../backup'
import { DemoStorage } from './demoStorage'
import { createStorage } from './index'
import { leaveGuest } from './guest'
import { applyBatch } from './applyBatch'
import { EMPTY_SNAPSHOT, type AccessStatus, type AuthResult, type AuthUser, type ExpenseInput, type Snapshot, type WriteBatch } from './types'

const AVATAR_COLORS = ['#3b82f6', '#ec4899', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4', '#ef4444', '#84cc16', '#f97316', '#14b8a6']
/** Coming back to the tab after this long reloads, so changes made elsewhere show up. */
const STALE_MS = 5 * 60 * 1000

export type ToastKind = 'success' | 'error' | 'info'
export interface Toast {
  id: number
  message: string
  kind: ToastKind
}

export interface GroupInput {
  id?: string
  name: string
  description: string | null
  kind: Group['kind']
  emoji: string | null
  color: string | null
  memberIds: string[]
}

export interface PaymentInput {
  group_id: string | null
  from: string
  to: string
  amountCents: number
  currency?: string
  date?: string
}

export interface PaymentMethodInput {
  /** Set when renaming or recolouring an existing one. */
  id?: string
  label: string
  kind: PaymentKind
  color: string
}

/** A category of the household's own. `keep` is the name of the one being edited, which may stay as it is. */
export interface CategoryInput {
  name: string
  color: string
  icon: CategoryIconName
  keep?: string
}

/** Asking someone to sign in. With `profileId` it is a friend who is already in the list. */
export interface InviteInput {
  name: string
  email: string
  profileId?: string
}

export interface ImportCommit {
  batch: ImportBatch
  expenses: ExpenseInput[]
  statementTxns: Omit<StatementTxn, 'batch_id' | 'created_at'>[]
  rules: MerchantRule[]
}

interface AppStoreValue {
  mode: Storage['mode']
  /** Sample data without an account, from "Continue as guest" on the sign-in page. Nothing reaches a database. */
  guest: boolean
  status: 'loading' | 'ready' | 'error'
  error: string | null
  user: AuthUser | null
  me: Profile | null
  /**
   * Signed in, but no active profile loaded: whether the account is invited to set one up, was
   * removed, or was never invited. null while unknown or not applicable.
   */
  access: AccessStatus | null
  data: Snapshot
  sharesOf: (expenseId: string) => ExpenseShare[]
  profileById: (id: string | null | undefined) => Profile | undefined
  refresh: () => Promise<void>
  signIn: (email: string, password: string) => Promise<AuthResult>
  signUp: (email: string, password: string) => Promise<AuthResult>
  signOut: () => Promise<void>
  claimProfile: (name: string, avatarColor: string, avatarEmoji: string | null) => Promise<void>
  updateMyProfile: (patch: { name: string; avatar_color: string; avatar_emoji: string | null }) => Promise<void>
  saveGroup: (input: GroupInput) => Promise<Group>
  archiveGroup: (id: string) => Promise<void>
  addMembers: (groupId: string, profileIds: string[]) => Promise<void>
  removeMember: (groupId: string, profileId: string) => Promise<void>
  addFriend: (name: string, email?: string | null) => Promise<Profile | null>
  /**
   * Puts someone on the sign-up list: a friend from the list, or a new person. Throws for bad
   * input; returns null when the backend refused the change (already reported).
   */
  inviteMember: (input: InviteInput) => Promise<Profile | null>
  /** Takes an invitation back before it was used: by profile, or by e-mail when nobody has signed up with it yet. */
  cancelInvite: (profileId: string | null, email?: string | null) => Promise<boolean>
  /**
   * Takes someone out of the household: off the sign-up list and out of every group, and they can
   * no longer see or change anything. Their expenses and balances are kept.
   */
  removePerson: (profileId: string) => Promise<boolean>
  /** Brings a removed person back; someone with a login may sign in again. */
  restorePerson: (profileId: string) => Promise<boolean>
  saveExpense: (input: ExpenseInput) => Promise<Expense>
  deleteExpense: (id: string) => Promise<void>
  recordPayment: (input: PaymentInput) => Promise<void>
  commitImport: (input: ImportCommit) => Promise<boolean>
  saveRule: (rule: MerchantRule) => Promise<void>
  deleteRule: (id: string) => Promise<void>
  /** Ways of paying that can still be picked (not archived). */
  paymentMethods: PaymentMethod[]
  paymentMethodById: (id: string | null | undefined) => PaymentMethod | undefined
  savePaymentMethod: (input: PaymentMethodInput) => Promise<void>
  /** Hides a way of paying from the pick list. Expenses that used it keep their record. */
  archivePaymentMethod: (id: string) => Promise<void>
  restorePaymentMethod: (id: string) => Promise<void>
  /**
   * Adds a category, or brings a removed one back under this name. Throws, with a plain message, for a
   * name that cannot be used. Resolves to false when the database refused the change.
   */
  saveCategory: (input: CategoryInput) => Promise<boolean>
  /** Takes a category out of the picker. Expenses keep it; its monthly budget goes with it. */
  removeCategory: (name: string) => Promise<boolean>
  restoreCategory: (name: string) => Promise<boolean>
  /** Monthly limits per category. */
  budgets: Budget[]
  saveBudget: (category: string, monthlyAmount: number) => Promise<void>
  deleteBudget: (category: string) => Promise<void>
  /** A link the browser can show a stored receipt at (null when there is nothing there). */
  receiptUrl: (path: string) => Promise<string | null>
  detachReceipt: (expenseId: string) => Promise<void>
  /** Saved copies of everything, newest first. */
  backups: BackupInfo[]
  /** No copy was made in the last week, so one is waiting to be made. */
  backupDue: boolean
  /** Copies everything now. A weekly copy comes back as null when there is no need for one. */
  createBackup: (kind?: BackupKind) => Promise<BackupInfo | null>
  /** Puts a saved copy back. How things are at that moment is saved as its own copy first. */
  restoreBackup: (id: string) => Promise<void>
  /** Saves a copy as a file in the downloads folder. */
  downloadBackup: (id: string) => Promise<void>
  /** Replaces everything with what a saved file holds. Throws, with a plain message, for any other file. */
  restoreFromFile: (text: string) => Promise<void>
  resetDemo: () => void
  toasts: Toast[]
  toast: (message: string, kind?: ToastKind) => void
  dismissToast: (id: number) => void
}

const AppContext = createContext<AppStoreValue | null>(null)

function messageOf(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

function recordFor(input: ExpenseInput, actor: string | null, now: string, receipt_path: string | null): { expense: Expense; shares: ExpenseShare[] } {
  const split: SplitInput = {
    amountCents: input.amountCents,
    participants: input.participants,
    method: input.method,
    payers: input.payers,
    values: input.values,
  }
  const problem = validateSplit(split)
  if (problem) throw new Error(problem)
  const id = input.id ?? input.new_id ?? newId()
  const shares = buildShares(split).map((s) => ({ expense_id: id, profile_id: s.profile_id, paid: fromCents(s.paid), owed: fromCents(s.owed) }))
  const payer = input.payers[0]?.profile_id ?? input.participants[0]!
  const expense: Expense = {
    id,
    group_id: input.group_id,
    description: input.description.trim() || (input.is_payment ? 'Payment' : 'Expense'),
    notes: input.notes?.trim() || null,
    amount: fromCents(input.amountCents),
    currency: input.currency,
    category: input.category,
    expense_date: input.date,
    payer_profile_id: payer,
    is_payment: !!input.is_payment,
    split_method: input.method,
    source: input.source ?? 'manual',
    import_batch_id: input.import_batch_id ?? null,
    payment_method_id: input.payment_method_id ?? null,
    receipt_path,
    created_by: actor,
    created_at: input.created_at ?? now,
    updated_at: now,
    deleted_at: null,
  }
  return { expense, shares }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const { storage, demo, guest } = useMemo(() => createStorage(), [])
  const [user, setUser] = useState<AuthUser | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [data, setData] = useState<Snapshot>(EMPTY_SNAPSHOT)
  const [access, setAccess] = useState<AccessStatus | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const toastSeq = useRef(0)
  const loadedAt = useRef(0)
  const writesInFlight = useRef(0)
  /** The signed-in user as refresh() sees it, whatever render it was created in. */
  const userRef = useRef<AuthUser | null>(null)
  // The category lookups every screen uses answer for this household: which categories it added
  // and which it removed. Kept in step with the data on every render, before any screen reads them.
  setHouseholdCategories(data.categories)
  const updateUser = useCallback((next: AuthUser | null) => {
    userRef.current = next
    setUser(next)
  }, [])

  const toast = useCallback((message: string, kind: ToastKind = 'info') => {
    const id = ++toastSeq.current
    setToasts((t) => [...t, { id, message, kind }])
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 7000 : 3500)
  }, [])
  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), [])

  const refresh = useCallback(async () => {
    try {
      const snapshot = await storage.load()
      const session = userRef.current
      setData(snapshot)
      setError(null)
      setStatus('ready')
      loadedAt.current = Date.now()
      // Signed in without an active profile: ask the backend why, since a non-member may not read it.
      if (storage.mode === 'supabase' && session && !snapshot.profiles.some((p) => p.user_id === session.id && !p.archived_at)) {
        setAccess(await storage.accessStatus())
      } else {
        setAccess(null)
      }
    } catch (e) {
      setError(messageOf(e))
      setStatus('error')
    }
  }, [storage])

  // Bootstrap: restore the session, then load data; keep listening for sign-in/out and remote changes.
  useEffect(() => {
    let active = true
    let stopRealtime: (() => void) | null = null
    void (async () => {
      const session = await storage.getSession()
      if (!active) return
      updateUser(session)
      if (session) await refresh()
      else setStatus('ready')
      if (session) stopRealtime = storage.subscribe(() => void refresh())
    })()
    const stopAuth = storage.onSessionChange((next) => {
      updateUser(next)
      if (next) void refresh()
      else {
        setData(EMPTY_SNAPSHOT)
        setStatus('ready')
      }
    })
    return () => {
      active = false
      stopAuth()
      stopRealtime?.()
    }
  }, [storage, refresh, updateUser])

  // Someone removed while signed in hears nothing from the live updates, so a tab that comes back
  // after a while reloads — which also picks up changes made on another device in the meantime.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || !user || writesInFlight.current > 0 || Date.now() - loadedAt.current < STALE_MS) return
      void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [user, refresh])

  const sharesIndex = useMemo(() => indexShares(data.shares), [data.shares])
  const sharesOf = useCallback((expenseId: string) => sharesIndex.get(expenseId) ?? [], [sharesIndex])
  const profileById = useCallback((id: string | null | undefined) => (id ? data.profiles.find((p) => p.id === id) : undefined), [data.profiles])

  const me = useMemo(() => data.profiles.find((p) => p.user_id === user?.id && !p.archived_at) ?? null, [data.profiles, user])

  /** Optimistic write: show the change at once, roll back to the truth if the backend refuses it. */
  const commit = useCallback(
    async (batch: WriteBatch): Promise<boolean> => {
      setData((d) => applyBatch(d, batch))
      writesInFlight.current += 1
      try {
        await storage.write(batch)
        return true
      } catch (e) {
        toast(messageOf(e), 'error')
        try {
          setData(await storage.load())
        } catch {
          /* the toast already explains the problem */
        }
        return false
      } finally {
        writesInFlight.current -= 1
      }
    },
    [storage, toast],
  )

  const signIn = useCallback((email: string, password: string) => storage.signIn(email, password), [storage])
  const signUp = useCallback((email: string, password: string) => storage.signUp(email, password), [storage])
  const signOut = useCallback(async () => {
    // A guest has no session to end: leaving is simply going back to where they came from.
    if (guest) return leaveGuest()
    await storage.signOut()
    setData(EMPTY_SNAPSHOT)
  }, [storage, guest])

  const claimProfile = useCallback(
    async (name: string, avatarColor: string, avatarEmoji: string | null) => {
      await storage.claimProfile(name, avatarColor, avatarEmoji)
      await refresh()
    },
    [storage, refresh],
  )

  const updateMyProfile = useCallback(
    async (patch: { name: string; avatar_color: string; avatar_emoji: string | null }) => {
      if (!me) return
      await commit({ profiles: [{ ...me, ...patch }] })
    },
    [me, commit],
  )

  const saveGroup = useCallback(
    async (input: GroupInput) => {
      const now = nowISO()
      const actor = me?.id ?? null
      const existing = input.id ? data.groups.find((g) => g.id === input.id) : undefined
      const group: Group = {
        id: existing?.id ?? newId(),
        name: input.name.trim(),
        description: input.description?.trim() || null,
        kind: input.kind,
        emoji: input.emoji,
        color: input.color,
        created_by: existing?.created_by ?? actor,
        archived_at: existing?.archived_at ?? null,
        created_at: existing?.created_at ?? now,
      }
      const current = new Set(data.members.filter((m) => m.group_id === group.id).map((m) => m.profile_id))
      const added: GroupMember[] = input.memberIds
        .filter((id) => !current.has(id))
        .map((profile_id) => ({ group_id: group.id, profile_id, joined_at: now, added_by: actor }))
      // Adding yourself to a group you just made isn't news.
      const others = added.filter((m) => m.profile_id !== actor)
      const activity = [
        makeActivity({
          kind: existing ? 'group_edited' : 'group_created',
          actor,
          group_id: group.id,
          detail: { name: group.name },
          at: now,
        }),
        ...others.map((m) =>
          makeActivity({ kind: 'member_added', actor, group_id: group.id, target: m.profile_id, detail: { group: group.name }, at: now }),
        ),
      ]
      await commit({ groups: [group], members: added, activity })
      return group
    },
    [me, data.groups, data.members, commit],
  )

  const archiveGroup = useCallback(
    async (id: string) => {
      const group = data.groups.find((g) => g.id === id)
      if (!group) return
      await commit({ groups: [{ ...group, archived_at: nowISO() }] })
    },
    [data.groups, commit],
  )

  const addMembers = useCallback(
    async (groupId: string, profileIds: string[]) => {
      const group = data.groups.find((g) => g.id === groupId)
      if (!group) return
      const now = nowISO()
      const current = new Set(data.members.filter((m) => m.group_id === groupId).map((m) => m.profile_id))
      const added = profileIds
        .filter((id) => !current.has(id))
        .map((profile_id) => ({ group_id: groupId, profile_id, joined_at: now, added_by: me?.id ?? null }))
      await commit({
        members: added,
        activity: added
          .filter((m) => m.profile_id !== me?.id)
          .map((m) => makeActivity({ kind: 'member_added', actor: me?.id ?? null, group_id: groupId, target: m.profile_id, detail: { group: group.name }, at: now })),
      })
    },
    [me, data.groups, data.members, commit],
  )

  const removeMember = useCallback(
    async (groupId: string, profileId: string) => {
      const group = data.groups.find((g) => g.id === groupId)
      await commit({
        members_delete: [{ group_id: groupId, profile_id: profileId }],
        activity: [
          makeActivity({
            kind: 'member_removed',
            actor: me?.id ?? null,
            group_id: groupId,
            target: profileId,
            detail: { group: group?.name ?? '' },
          }),
        ],
      })
    },
    [me, data.groups, commit],
  )

  const addFriend = useCallback(
    async (name: string, email: string | null = null): Promise<Profile | null> => {
      if (!me) throw new Error('Sign in first.')
      const now = nowISO()
      const existing = data.profiles.find((p) => !p.archived_at && p.name.toLowerCase() === name.trim().toLowerCase())
      if (existing) {
        if (!data.friendships.some((f) => f.profile_id === me.id && f.friend_id === existing.id)) {
          const linked = await commit({ friendships: [{ profile_id: me.id, friend_id: existing.id, created_at: now }] })
          if (!linked) return null
        }
        return existing
      }
      const profile: Profile = {
        id: newId(),
        user_id: null,
        name: name.trim(),
        email,
        avatar_color: AVATAR_COLORS[data.profiles.length % AVATAR_COLORS.length]!,
        avatar_emoji: null,
        default_currency: me.default_currency,
        created_by: me.id,
        archived_at: null,
        created_at: now,
      }
      // null when the backend refused it; the reason is already on screen.
      const saved = await commit({
        profiles: [profile],
        friendships: [{ profile_id: me.id, friend_id: profile.id, created_at: now }],
        activity: [makeActivity({ kind: 'friend_added', actor: me.id, target: profile.id, detail: { name: profile.name }, at: now })],
      })
      return saved ? profile : null
    },
    [me, data.profiles, data.friendships, commit],
  )

  const inviteMember = useCallback(
    async (input: InviteInput) => {
      if (!me) throw new Error('Sign in first.')
      // No account can be made with sample data, so there is nobody to invite.
      if (demo) throw new Error(INVITES_UNAVAILABLE)
      const email = emailKey(input.email)
      const problem = emailProblem(email)
      if (problem) throw new Error(problem)
      const name = input.name.trim()
      if (!name) throw new Error('Enter their name.')
      const friend = input.profileId ? data.profiles.find((p) => p.id === input.profileId) : undefined
      if (input.profileId && (!friend || friend.archived_at)) throw new Error('That person is no longer in the list.')
      if (friend?.user_id) throw new Error(`${friend.name} can already sign in.`)
      // One address, one person.
      const holder = data.profiles.find((p) => p.id !== friend?.id && emailKey(p.email) === email)
      if (holder) {
        throw new Error(
          holder.archived_at
            ? `${email} belongs to ${holder.name}, who was removed. Add them back instead.`
            : `${email} is already in your list as ${holder.name}.`,
        )
      }
      const now = nowISO()
      const invited: AllowedEmail = friend
        ? { email, name: friend.name, avatar_color: friend.avatar_color, avatar_emoji: friend.avatar_emoji, default_currency: friend.default_currency }
        : { email, name, avatar_color: AVATAR_COLORS[data.profiles.length % AVATAR_COLORS.length]!, avatar_emoji: null, default_currency: me.default_currency }
      const person: Profile = friend ?? {
        id: newId(),
        user_id: null,
        name,
        email,
        avatar_color: invited.avatar_color,
        avatar_emoji: null,
        default_currency: me.default_currency,
        created_by: me.id,
        archived_at: null,
        created_at: now,
      }
      const saved = await commit({
        // The profile carries the address too, so signing in later attaches the login to this very person.
        profiles: [friend ? { ...friend, email } : person],
        allowed_emails: [invited],
        ...(friend ? {} : { friendships: [{ profile_id: me.id, friend_id: person.id, created_at: now }] }),
        activity: [makeActivity({ kind: 'person_invited', actor: me.id, target: person.id, detail: { name: person.name }, at: now })],
      })
      return saved ? { ...person, email } : null
    },
    [me, demo, data.profiles, commit],
  )

  const cancelInvite = useCallback(
    async (profileId: string | null, email: string | null | undefined = undefined): Promise<boolean> => {
      const person = profileId ? data.profiles.find((p) => p.id === profileId) : undefined
      if (person?.archived_at) return false
      if (person?.user_id) throw new Error(`${person.name} has already signed in.`)
      const address = emailKey(person ? person.email : email)
      if (!address) throw new Error('There is no e-mail address to take back.')
      return commit({
        allowed_emails_delete: [address],
        activity: [
          makeActivity({ kind: 'person_uninvited', actor: me?.id ?? null, target: person?.id ?? null, detail: { name: person?.name ?? data.allowedEmails.find((a) => a.email === address)?.name ?? address } }),
        ],
      })
    },
    [me, data.profiles, data.allowedEmails, commit],
  )

  const removePerson = useCallback(
    async (profileId: string): Promise<boolean> => {
      if (profileId === me?.id) throw new Error('You can’t remove yourself.')
      const person = data.profiles.find((p) => p.id === profileId)
      if (!person || person.archived_at) return false
      return commit({
        people_remove: [person.id],
        activity: [makeActivity({ kind: 'person_removed', actor: me?.id ?? null, target: person.id, detail: { name: person.name } })],
      })
    },
    [me, data.profiles, commit],
  )

  const restorePerson = useCallback(
    async (profileId: string): Promise<boolean> => {
      const person = data.profiles.find((p) => p.id === profileId)
      if (!person?.archived_at) return false
      return commit({
        // Whoever has a login comes back able to use it, so their address goes on the list in the same breath.
        ...(person.user_id && person.email
          ? {
              allowed_emails: [
                { email: emailKey(person.email), name: person.name, avatar_color: person.avatar_color, avatar_emoji: person.avatar_emoji, default_currency: person.default_currency },
              ],
            }
          : {}),
        people_restore: [person.id],
        activity: [makeActivity({ kind: 'person_restored', actor: me?.id ?? null, target: person.id, detail: { name: person.name } })],
      })
    },
    [me, data.profiles, commit],
  )

  const saveExpense = useCallback(
    async (input: ExpenseInput) => {
      if (input.amountCents <= 0) throw new Error('Enter an amount greater than zero.')
      const now = nowISO()
      const actor = me?.id ?? null
      // The id is fixed before anything is saved, because the receipt photo is stored under it.
      const id = input.id ?? input.new_id ?? newId()
      const prepared: ExpenseInput = { ...input, new_id: id }
      const addedKind: ActivityKind = input.is_payment ? 'payment_added' : 'expense_added'
      const editedKind: ActivityKind = input.is_payment ? 'payment_edited' : 'expense_edited'
      // The photo goes up first, so the row and its receipt are saved in one step.
      let receiptPath: string | null = null
      if (input.receipt) receiptPath = await storage.saveReceipt(id, input.receipt)
      if (input.id) {
        const before = data.expenses.find((e) => e.id === input.id)
        if (!before) {
          if (receiptPath) void storage.deleteReceipt(receiptPath)
          throw new Error('That expense no longer exists.')
        }
        const beforeShares = sharesOf(input.id)
        const built = recordFor(prepared, before.created_by, now, receiptPath)
        // Bookkeeping fields stay as they were; everything the form covers is replaced.
        const updated: Expense = {
          ...built.expense,
          id: before.id,
          group_id: before.group_id,
          source: before.source,
          import_batch_id: before.import_batch_id,
          receipt_path: input.receipt ? receiptPath : input.removeReceipt ? null : before.receipt_path,
          created_by: before.created_by,
          created_at: before.created_at,
          deleted_at: before.deleted_at,
        }
        const changes = describeExpenseChanges(before, updated, beforeShares, built.shares)
        const ok = await commit({
          expenses_update: [updated],
          shares_delete: [before.id],
          shares_insert: built.shares,
          activity: changes.length
            ? [
                makeActivity({
                  kind: editedKind,
                  actor,
                  group_id: updated.group_id,
                  expense_id: updated.id,
                  detail: { description: updated.description, amount: updated.amount, currency: updated.currency, changes },
                  at: now,
                }),
              ]
            : [],
        })
        if (ok) {
          // A replaced or removed photo is not needed any more.
          if (before.receipt_path && before.receipt_path !== updated.receipt_path) void storage.deleteReceipt(before.receipt_path).catch(() => undefined)
        } else if (receiptPath && receiptPath !== before.receipt_path) {
          void storage.deleteReceipt(receiptPath).catch(() => undefined)
        }
        return updated
      }
      const built = recordFor(prepared, actor, now, receiptPath)
      const detail: Record<string, unknown> = { description: built.expense.description, amount: built.expense.amount, currency: built.expense.currency }
      if (input.is_payment && input.participants.length === 2) {
        detail.from = input.payers[0]?.profile_id
        detail.to = input.participants.find((p) => p !== detail.from)
      }
      const ok = await commit({
        expenses_insert: [built.expense],
        shares_insert: built.shares,
        activity: [makeActivity({ kind: addedKind, actor, group_id: built.expense.group_id, expense_id: built.expense.id, detail, at: now })],
      })
      if (!ok && receiptPath) void storage.deleteReceipt(receiptPath).catch(() => undefined)
      return built.expense
    },
    [me, data.expenses, sharesOf, commit, storage],
  )

  const deleteExpense = useCallback(
    async (id: string) => {
      const expense = data.expenses.find((e) => e.id === id)
      if (!expense) return
      const now = nowISO()
      const ok = await commit({
        expenses_update: [{ ...expense, deleted_at: now, updated_at: now }],
        activity: [
          makeActivity({
            kind: expense.is_payment ? 'payment_deleted' : 'expense_deleted',
            actor: me?.id ?? null,
            group_id: expense.group_id,
            expense_id: expense.id,
            detail: { description: expense.description, amount: expense.amount, currency: expense.currency },
            at: now,
          }),
        ],
      })
      if (ok && expense.receipt_path) void storage.deleteReceipt(expense.receipt_path).catch(() => undefined)
    },
    [me, data.expenses, commit, storage],
  )

  const recordPayment = useCallback(
    async (input: PaymentInput) => {
      if (input.amountCents <= 0) throw new Error('Enter an amount greater than zero.')
      const from = profileById(input.from)
      const to = profileById(input.to)
      await saveExpense({
        group_id: input.group_id,
        description: `${from?.name ?? 'Someone'} paid ${to?.name ?? 'someone'}`,
        amountCents: input.amountCents,
        currency: input.currency ?? me?.default_currency ?? 'CAD',
        category: PAYMENT_CATEGORY,
        date: input.date ?? todayISO(),
        participants: [input.from, input.to],
        payers: [{ profile_id: input.from, amount: input.amountCents }],
        method: 'exact',
        values: { [input.from]: 0, [input.to]: input.amountCents },
        is_payment: true,
        notes: null,
      })
    },
    [me, profileById, saveExpense],
  )

  const commitImport = useCallback(
    async (input: ImportCommit) => {
      const now = nowISO()
      const actor = me?.id ?? null
      const records = input.expenses.map((e) => recordFor(e, actor, now, null))
      const ok = await commit({
        batches: [{ ...input.batch, created_by: actor, created_at: now }],
        expenses_insert: records.map((r) => r.expense),
        shares_insert: records.flatMap((r) => r.shares),
        statement_txns: input.statementTxns.map((t) => ({ ...t, batch_id: input.batch.id, created_at: now })),
        rules: input.rules,
        activity: [
          makeActivity({
            kind: 'import_completed',
            actor,
            group_id: input.batch.group_id,
            detail: { kind: input.batch.kind, file_name: input.batch.file_name, imported: input.batch.imported_rows },
            at: now,
          }),
        ],
      })
      return ok
    },
    [me, commit],
  )

  const saveRule = useCallback(async (rule: MerchantRule) => { await commit({ rules: [rule] }) }, [commit])
  const deleteRule = useCallback(async (id: string) => { await commit({ rules_delete: [id] }) }, [commit])

  const paymentMethods = useMemo(() => data.paymentMethods.filter((m) => !m.archived_at), [data.paymentMethods])
  const paymentMethodIndex = useMemo(() => new Map(data.paymentMethods.map((m) => [m.id, m])), [data.paymentMethods])
  const paymentMethodById = useCallback((id: string | null | undefined) => (id ? paymentMethodIndex.get(id) : undefined), [paymentMethodIndex])

  const savePaymentMethod = useCallback(
    async (input: PaymentMethodInput) => {
      const now = nowISO()
      const existing = input.id ? data.paymentMethods.find((m) => m.id === input.id) : undefined
      const method: PaymentMethod = {
        id: existing?.id ?? newId(),
        label: input.label.trim(),
        kind: input.kind,
        color: input.color,
        sort_order: existing?.sort_order ?? Math.max(0, ...data.paymentMethods.map((m) => m.sort_order)) + 1,
        archived_at: existing?.archived_at ?? null,
        created_by: existing?.created_by ?? me?.id ?? null,
        created_at: existing?.created_at ?? now,
      }
      await commit({ payment_methods: [method] })
    },
    [me, data.paymentMethods, commit],
  )

  const archivePaymentMethod = useCallback(
    async (id: string) => {
      const method = data.paymentMethods.find((m) => m.id === id)
      if (!method) return
      await commit({ payment_methods: [{ ...method, archived_at: nowISO() }] })
    },
    [data.paymentMethods, commit],
  )

  const restorePaymentMethod = useCallback(
    async (id: string) => {
      const method = data.paymentMethods.find((m) => m.id === id)
      if (method) await commit({ payment_methods: [{ ...method, archived_at: null }] })
    },
    [data.paymentMethods, commit],
  )

  const saveCategory = useCallback(
    async (input: CategoryInput) => {
      const problem = categoryNameProblem(input.name, input.keep)
      if (problem) throw new Error(problem)
      // One of the app's own categories keeps the spelling, colour and icon the app gives it.
      const builtIn = !!builtInName(input.name)
      const name = builtIn ? (builtInName(input.name) ?? input.name) : input.name.trim()
      const existing = data.categories.find((c) => c.name === name)
      const now = nowISO()
      const row: Category = {
        name,
        color: builtIn ? null : input.color,
        icon: builtIn ? null : input.icon,
        archived_at: null,
        created_by: existing?.created_by ?? me?.id ?? null,
        created_at: existing?.created_at ?? now,
      }
      return commit({ categories: [row] })
    },
    [me, data.categories, commit],
  )

  const removeCategory = useCallback(
    async (name: string): Promise<boolean> => {
      // General is where unknown categories land, so it has to stay.
      if (name === ALWAYS_THERE || !isCategory(name)) return true
      const existing = data.categories.find((c) => c.name === name)
      const now = nowISO()
      const row: Category = {
        name,
        color: existing?.color ?? null,
        icon: existing?.icon ?? null,
        archived_at: now,
        created_by: existing?.created_by ?? me?.id ?? null,
        created_at: existing?.created_at ?? now,
      }
      return commit({ categories: [row], budgets_delete: data.budgets.some((b) => b.category === name) ? [name] : [] })
    },
    [me, data.categories, data.budgets, commit],
  )

  const restoreCategory = useCallback(
    async (name: string): Promise<boolean> => {
      const existing = data.categories.find((c) => c.name === name)
      return existing ? commit({ categories: [{ ...existing, archived_at: null }] }) : true
    },
    [data.categories, commit],
  )

  const saveBudget = useCallback(
    async (category: string, monthlyAmount: number) => {
      if (!Number.isFinite(monthlyAmount) || monthlyAmount <= 0) throw new Error('Enter a monthly amount greater than zero.')
      await commit({ budgets: [{ category, monthly_amount: Math.round(monthlyAmount * 100) / 100, updated_by: me?.id ?? null, updated_at: nowISO() }] })
    },
    [me, commit],
  )
  const deleteBudget = useCallback(async (category: string) => { await commit({ budgets_delete: [category] }) }, [commit])

  const receiptUrl = useCallback((path: string) => storage.receiptUrl(path), [storage])
  const detachReceipt = useCallback(
    async (id: string) => {
      const expense = data.expenses.find((e) => e.id === id)
      if (!expense?.receipt_path) return
      const now = nowISO()
      const ok = await commit({ expenses_update: [{ ...expense, receipt_path: null, updated_at: now }] })
      if (ok) void storage.deleteReceipt(expense.receipt_path).catch(() => undefined)
    },
    [data.expenses, commit, storage],
  )

  const resetDemo = useCallback(() => {
    if (demo instanceof DemoStorage) {
      demo.reset()
      void refresh()
    }
  }, [demo, refresh])

  const loadBackups = useCallback(async () => {
    const list = await storage.loadBackups()
    setData((d) => ({ ...d, backups: list }))
  }, [storage])

  const createBackup = useCallback(
    async (kind: BackupKind = 'manual'): Promise<BackupInfo | null> => {
      const made = await storage.createBackup(kind)
      if (made) await loadBackups()
      return made
    },
    [storage, loadBackups],
  )

  const restoreBackup = useCallback(
    async (id: string) => {
      await storage.restoreBackup(id)
      await refresh()
    },
    [storage, refresh],
  )

  const restoreFromFile = useCallback(
    async (text: string) => {
      await storage.restoreContents(parseBackupFile(text))
      await refresh()
    },
    [storage, refresh],
  )

  const downloadBackup = useCallback(
    async (id: string) => {
      const contents = await storage.backupContents(id)
      const name = backupFileName(contents.taken_at || data.backups.find((b) => b.id === id)?.created_at || nowISO())
      saveFile(new Blob([JSON.stringify(contents, null, 2)], { type: 'application/json' }), name)
    },
    [storage, data.backups],
  )

  const backupDue = isBackupDue(data.backups)

  // The weekly copy: asked for once a session per person, the first time the app is opened after
  // a week without one. Quiet when it can't be done — the Backups screen shows how old the newest is.
  const weeklyCopyAsked = useRef<string | null>(null)
  useEffect(() => {
    if (!me || status !== 'ready' || !backupDue || weeklyCopyAsked.current === me.id) return
    weeklyCopyAsked.current = me.id
    void storage
      .createBackup('auto')
      .then((made) => (made ? loadBackups() : undefined))
      .catch(() => undefined)
  }, [storage, me, status, backupDue, loadBackups])

  const value: AppStoreValue = {
    mode: storage.mode,
    guest,
    status,
    error,
    user,
    me,
    access,
    data,
    sharesOf,
    profileById,
    refresh,
    signIn,
    signUp,
    signOut,
    claimProfile,
    updateMyProfile,
    saveGroup,
    archiveGroup,
    addMembers,
    removeMember,
    addFriend,
    inviteMember,
    cancelInvite,
    removePerson,
    restorePerson,
    saveExpense,
    deleteExpense,
    recordPayment,
    commitImport,
    saveRule,
    deleteRule,
    paymentMethods,
    paymentMethodById,
    savePaymentMethod,
    archivePaymentMethod,
    restorePaymentMethod,
    saveCategory,
    removeCategory,
    restoreCategory,
    budgets: data.budgets,
    saveBudget,
    deleteBudget,
    receiptUrl,
    detachReceipt,
    backups: data.backups,
    backupDue,
    createBackup,
    restoreBackup,
    downloadBackup,
    restoreFromFile,
    resetDemo,
    toasts,
    toast,
    dismissToast,
  }

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp(): AppStoreValue {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>')
  return ctx
}
