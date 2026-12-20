import type { Activity, BackupInfo, BackupKind, Friendship } from '../types'
import { EMPTY_SNAPSHOT, type AccessStatus, type AuthResult, type AuthUser, type Snapshot, type Storage, type WriteBatch } from './types'
import { applyBatch } from './applyBatch'
import { DEMO_SAHI, DEMO_SURYA, DEMO_DEV, buildDemoAllowedEmails, buildDemoBudgets, buildDemoExpenses, buildDemoGroups, buildDemoMembers, buildDemoPaymentMethods, buildDemoProfiles, buildDemoRules } from './demoSeed'
import { newId } from '../id'
import { makeActivity } from '../activity'
import { BACKUP_EVERY_MS, fromBackupData, sameContents, toBackupData, type BackupData } from '../backup'
import { clearReceipts, getReceipt, putReceipt, removeReceipt } from './idbReceipts'

// Bumped whenever the saved shape changes, so an older browser's sample data is replaced instead of crashing.
const STORAGE_KEY = 'accounts.demo.v5'
/** Saved copies are kept apart from the data, so resetting the sample data need not touch them. */
const BACKUPS_KEY = 'accounts.demo.backups'
const RECEIPT_PREFIX = 'demo:'
const DEMO_USER: AuthUser = { id: 'demo-user', email: 'surya@example.com' }
/** How many of each kind are kept, as in the database. */
const KEEP: Record<BackupKind, number> = { auto: 2, manual: 3 }

interface DemoBackup {
  info: BackupInfo
  data: BackupData
}

/**
 * Demo mode: used when no Supabase project is configured. Everything lives in this browser's
 * localStorage, seeded with sample data, so the whole app can be explored without a backend.
 */
export class DemoStorage implements Storage {
  readonly mode = 'demo' as const
  private state: Snapshot
  private listeners = new Set<() => void>()
  /** Object URLs already handed out, so a receipt is not decoded again for every render. */
  private urls = new Map<string, string>()
  /** Saved copies, newest first. */
  private backups: DemoBackup[]

  constructor(seed: Snapshot, backups: DemoBackup[] = []) {
    this.state = seed
    this.backups = backups
  }

  static create(): DemoStorage {
    let snapshot: Snapshot | null = null
    let backups: DemoBackup[] = []
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null
      if (raw) {
        const parsed = JSON.parse(raw) as Snapshot
        if (Array.isArray(parsed.profiles) && Array.isArray(parsed.expenses) && Array.isArray(parsed.paymentMethods) && Array.isArray(parsed.budgets) && Array.isArray(parsed.allowedEmails) && Array.isArray(parsed.backups)) snapshot = parsed
      }
      const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(BACKUPS_KEY) : null
      const parsedBackups = saved ? (JSON.parse(saved) as DemoBackup[]) : []
      if (Array.isArray(parsedBackups) && parsedBackups.every((b) => b?.info && Array.isArray(b.data?.expenses))) backups = parsedBackups
    } catch {
      snapshot = null
    }
    const storage = new DemoStorage(snapshot ?? demoSnapshot(), backups)
    storage.listBackups()
    return storage
  }

  async getSession(): Promise<AuthUser | null> {
    return DEMO_USER
  }

  onSessionChange(cb: (user: AuthUser | null) => void): () => void {
    cb(DEMO_USER)
    return () => undefined
  }

  async signIn(): Promise<AuthResult> {
    return {}
  }

  async signUp(): Promise<AuthResult> {
    return { error: 'Demo mode has no sign-up. Connect Supabase to create real accounts.' }
  }

  async signOut(): Promise<void> {
    return undefined
  }

  async load(): Promise<Snapshot> {
    return this.state
  }

  async write(batch: WriteBatch): Promise<Record<string, number>> {
    // The demo runs as Surya; activity rows are attributed to the signed-in profile, and, as in
    // the database, nobody can remove themselves.
    const normalized: WriteBatch = {
      ...batch,
      activity: batch.activity?.map((a) => ({ ...a, actor_profile_id: a.actor_profile_id ?? DEMO_SURYA })),
      people_remove: batch.people_remove?.filter((id) => id !== DEMO_SURYA),
    }
    const before = count(this.state)
    this.state = applyBatch(this.state, normalized)
    persist(this.state)
    const after = count(this.state)
    const delta: Record<string, number> = {}
    for (const k of Object.keys(after) as (keyof Snapshot)[]) delta[k] = (after[k] ?? 0) - (before[k] ?? 0)
    return delta
  }

  async claimProfile(): Promise<string> {
    return DEMO_SURYA
  }

  async accessStatus(): Promise<AccessStatus> {
    return 'member'
  }

  async saveReceipt(expenseId: string, file: Blob): Promise<string> {
    const path = `${RECEIPT_PREFIX}${expenseId}`
    await putReceipt(path, file)
    this.dropUrl(path)
    return path
  }

  async receiptUrl(path: string): Promise<string | null> {
    const existing = this.urls.get(path)
    if (existing) return existing
    const blob = path.startsWith(RECEIPT_PREFIX) ? await getReceipt(path) : null
    if (!blob) return null
    const url = URL.createObjectURL(blob)
    this.urls.set(path, url)
    return url
  }

  async deleteReceipt(path: string): Promise<void> {
    this.dropUrl(path)
    if (path.startsWith(RECEIPT_PREFIX)) await removeReceipt(path)
  }

  async loadBackups(): Promise<BackupInfo[]> {
    return this.state.backups
  }

  async createBackup(kind: BackupKind, label?: string): Promise<BackupInfo | null> {
    if (kind === 'auto') {
      const newest = this.backups[this.backups.length - 1]
      // The same two reasons to skip as in the database.
      if (newest && Date.now() - Date.parse(newest.info.created_at) < BACKUP_EVERY_MS) return null
      if (newest && sameContents(toBackupData(this.state), newest.data)) return null
    }
    const info = this.copy(kind, kind === 'manual' ? (label ?? null) : null)
    if (kind === 'manual') this.state = applyBatch(this.state, { activity: [makeActivity({ kind: 'backup_created', actor: DEMO_SURYA, detail: { backup_id: info.id } })] })
    persist(this.state)
    return info
  }

  async restoreBackup(id: string): Promise<void> {
    const found = this.backups.find((b) => b.info.id === id)
    if (!found) throw new Error('That copy is no longer there. Close this screen and open it again to see the current list.')
    await this.restoreContents(found.data)
  }

  async backupContents(id: string): Promise<BackupData> {
    const found = this.backups.find((b) => b.info.id === id)
    if (!found) throw new Error('That copy is no longer there. Close this screen and open it again to see the current list.')
    return found.data
  }

  async restoreContents(data: BackupData): Promise<void> {
    // How things are now is saved first, so the restore can be undone — as with the real database.
    this.copy('manual', 'Before restoring')
    this.state = applyBatch(
      { ...EMPTY_SNAPSHOT, ...fromBackupData(data), backups: this.state.backups },
      { activity: [makeActivity({ kind: 'backup_restored', actor: DEMO_SURYA, detail: { taken_at: data.taken_at, source: 'stored' } })] },
    )
    persist(this.state)
  }

  /** Keeps the data, the saved copies and what the app shows saying the same thing. */
  private listBackups(): void {
    // Copies are stored in the order they were made, newest last.
    this.state = { ...this.state, backups: [...this.backups].reverse().map((b) => b.info) }
    try {
      localStorage.setItem(BACKUPS_KEY, JSON.stringify(this.backups))
    } catch {
      // Storage full or blocked: the copies last as long as the page is open.
    }
  }

  /** Saves a copy of everything as it is now, keeps only the newest few of its kind, and returns its entry in the list. */
  private copy(kind: BackupKind, label: string | null): BackupInfo {
    const data = toBackupData(this.state)
    const info: BackupInfo = {
      id: newId(),
      kind,
      label,
      created_at: data.taken_at,
      created_by: DEMO_SURYA,
      size_bytes: new Blob([JSON.stringify(data)]).size,
      expense_count: data.expenses.length,
    }
    this.backups.push({ info, data })
    const ofKind = this.backups.filter((b) => b.info.kind === kind)
    const stale = new Set(ofKind.slice(0, Math.max(0, ofKind.length - KEEP[kind])).map((b) => b.info.id))
    this.backups = this.backups.filter((b) => !stale.has(b.info.id))
    this.listBackups()
    return info
  }

  subscribe(onChange: () => void): () => void {
    this.listeners.add(onChange)
    return () => {
      this.listeners.delete(onChange)
    }
  }

  /** Forget everything and start over from the sample data. Saved copies are left alone. */
  reset(): void {
    this.state = demoSnapshot()
    this.listBackups()
    persist(this.state)
    for (const path of this.urls.keys()) this.dropUrl(path)
    void clearReceipts()
    for (const l of this.listeners) l()
  }

  private dropUrl(path: string): void {
    const url = this.urls.get(path)
    if (url) URL.revokeObjectURL(url)
    this.urls.delete(path)
  }
}

function count(s: Snapshot): Record<string, number> {
  return {
    profiles: s.profiles.length,
    allowedEmails: s.allowedEmails.length,
    friendships: s.friendships.length,
    groups: s.groups.length,
    members: s.members.length,
    expenses: s.expenses.length,
    shares: s.shares.length,
    activity: s.activity.length,
    rules: s.rules.length,
    batches: s.batches.length,
    statementTxns: s.statementTxns.length,
    paymentMethods: s.paymentMethods.length,
    budgets: s.budgets.length,
    categories: s.categories.length,
    backups: s.backups.length,
  }
}

function persist(state: Snapshot): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Storage full or blocked: the session keeps working in memory.
  }
}

function demoSnapshot(): Snapshot {
  const { expenses, shares } = buildDemoExpenses()
  const friendships: Friendship[] = [
    { profile_id: DEMO_SURYA, friend_id: DEMO_SAHI, created_at: new Date().toISOString() },
    { profile_id: DEMO_SAHI, friend_id: DEMO_SURYA, created_at: new Date().toISOString() },
    { profile_id: DEMO_SURYA, friend_id: DEMO_DEV, created_at: new Date().toISOString() },
  ]
  const activity: Activity[] = expenses.map((e) => ({
    id: newId(),
    kind: e.is_payment ? 'payment_added' : 'expense_added',
    actor_profile_id: e.created_by,
    group_id: e.group_id,
    expense_id: e.id,
    target_profile_id: null,
    detail: { description: e.description, amount: e.amount, currency: e.currency },
    created_at: e.created_at,
  }))
  return {
    ...EMPTY_SNAPSHOT,
    profiles: buildDemoProfiles(),
    allowedEmails: buildDemoAllowedEmails(),
    friendships,
    groups: buildDemoGroups(),
    members: buildDemoMembers(),
    expenses,
    shares,
    activity: activity.sort((a, b) => (a.created_at < b.created_at ? 1 : -1)),
    rules: buildDemoRules(),
    paymentMethods: buildDemoPaymentMethods(),
    budgets: buildDemoBudgets(),
  }
}
