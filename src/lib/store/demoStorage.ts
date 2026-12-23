import type { Activity, BackupInfo, BackupKind, Friendship } from '../types'
import { EMPTY_SNAPSHOT, type AccessStatus, type AuthResult, type AuthUser, type Snapshot, type Storage, type WriteBatch } from './types'
import { applyBatch } from './applyBatch'
import { DEMO_PEOPLE, buildDemoAllowedEmails, buildDemoBudgets, buildDemoExpenses, buildDemoGroups, buildDemoMembers, buildDemoPaymentMethods, buildDemoProfiles, buildDemoRules } from './demoSeed'
import { newId } from '../id'
import { makeActivity } from '../activity'
import { BACKUP_EVERY_MS, fromBackupData, sameContents, toBackupData, type BackupData } from '../backup'
import { clearReceipts, getReceipt, putReceipt, removeReceipt } from './idbReceipts'

interface Sample {
  /** Bumped whenever the sample data or its saved shape changes, so a browser's older copy is replaced. */
  key: string
  /** Saved copies are kept apart from the data, so resetting the sample data need not touch them. */
  backupsKey: string
}

/** The two sets of sample data: the local demo (no project configured) and the guest view of the sign-in page. */
const SAMPLES = {
  demo: { key: 'accounts.demo.v6', backupsKey: 'accounts.demo.backups' },
  guest: { key: 'accounts.guest.v2', backupsKey: 'accounts.guest.backups' },
} as const satisfies Record<string, Sample>
export type SampleSet = keyof typeof SAMPLES

const RECEIPT_PREFIX = 'demo:'
/** The sign-in the sample data knows: it is what joins the signed-in person to "their" profile. */
const DEMO_USER_ID = 'demo-user'
/** Who the sample data is signed in as. */
const DEMO_ME = DEMO_PEOPLE.me.id
/** How many of each kind are kept, as in the database. */
const KEEP: Record<BackupKind, number> = { auto: 2, manual: 3 }

interface DemoBackup {
  info: BackupInfo
  data: BackupData
}

/**
 * Sample data in this browser's localStorage, seeded so the whole app can be explored without a
 * backend: the demo mode used when no Supabase project is configured, and the guest view of the
 * sign-in page ("Continue as guest"). Both show the same people and expenses, signed in as
 * Jane Doe, and keep their data apart.
 */
export class DemoStorage implements Storage {
  readonly mode = 'demo' as const
  private set: Sample
  private user: AuthUser
  private state: Snapshot
  private listeners = new Set<() => void>()
  /** Object URLs already handed out, so a receipt is not decoded again for every render. */
  private urls = new Map<string, string>()
  /** Saved copies, newest first. */
  private backups: DemoBackup[]

  constructor(set: SampleSet, seed: Snapshot, backups: DemoBackup[] = []) {
    this.set = SAMPLES[set]
    this.user = { id: DEMO_USER_ID, email: DEMO_PEOPLE.me.email }
    this.state = seed
    this.backups = backups
  }

  static create(set: SampleSet = 'demo'): DemoStorage {
    const { key, backupsKey } = SAMPLES[set]
    let snapshot: Snapshot | null = null
    let backups: DemoBackup[] = []
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null
      if (raw) {
        const parsed = JSON.parse(raw) as Snapshot
        if (Array.isArray(parsed.profiles) && Array.isArray(parsed.expenses) && Array.isArray(parsed.paymentMethods) && Array.isArray(parsed.budgets) && Array.isArray(parsed.allowedEmails) && Array.isArray(parsed.backups)) snapshot = parsed
      }
      const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(backupsKey) : null
      const parsedBackups = saved ? (JSON.parse(saved) as DemoBackup[]) : []
      if (Array.isArray(parsedBackups) && parsedBackups.every((b) => b?.info && Array.isArray(b.data?.expenses))) backups = parsedBackups
    } catch {
      snapshot = null
    }
    const storage = new DemoStorage(set, snapshot ?? demoSnapshot(), backups)
    storage.listBackups()
    return storage
  }

  async getSession(): Promise<AuthUser | null> {
    return this.user
  }

  onSessionChange(cb: (user: AuthUser | null) => void): () => void {
    cb(this.user)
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
    // The sample runs as Jane; activity rows are attributed to the signed-in profile, and, as in
    // the database, nobody can remove themselves.
    const normalized: WriteBatch = {
      ...batch,
      activity: batch.activity?.map((a) => ({ ...a, actor_profile_id: a.actor_profile_id ?? DEMO_ME })),
      people_remove: batch.people_remove?.filter((id) => id !== DEMO_ME),
    }
    const before = count(this.state)
    this.state = applyBatch(this.state, normalized)
    this.persist()
    const after = count(this.state)
    const delta: Record<string, number> = {}
    for (const k of Object.keys(after) as (keyof Snapshot)[]) delta[k] = (after[k] ?? 0) - (before[k] ?? 0)
    return delta
  }

  async claimProfile(): Promise<string> {
    return DEMO_ME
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
    if (kind === 'manual') this.state = applyBatch(this.state, { activity: [makeActivity({ kind: 'backup_created', actor: DEMO_ME, detail: { backup_id: info.id } })] })
    this.persist()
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
      { activity: [makeActivity({ kind: 'backup_restored', actor: DEMO_ME, detail: { taken_at: data.taken_at, source: 'stored' } })] },
    )
    this.persist()
  }

  /** Keeps the data, the saved copies and what the app shows saying the same thing. */
  private listBackups(): void {
    // Copies are stored in the order they were made, newest last.
    this.state = { ...this.state, backups: [...this.backups].reverse().map((b) => b.info) }
    try {
      localStorage.setItem(this.set.backupsKey, JSON.stringify(this.backups))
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
      created_by: DEMO_ME,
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
    this.persist()
    for (const path of this.urls.keys()) this.dropUrl(path)
    // Receipt photos go too. Should that storage be blocked, the data still resets.
    clearReceipts().catch(() => undefined)
    for (const l of this.listeners) l()
  }

  private persist(): void {
    try {
      localStorage.setItem(this.set.key, JSON.stringify(this.state))
    } catch {
      // Storage full or blocked: the session keeps working in memory.
    }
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

function demoSnapshot(): Snapshot {
  const { expenses, shares } = buildDemoExpenses()
  const { me, partner, sarah, anya } = DEMO_PEOPLE
  const now = new Date().toISOString()
  // Jane has the other three as friends; Surya B has Jane back, as when two members add each other.
  const friendships: Friendship[] = [
    { profile_id: me.id, friend_id: partner.id, created_at: now },
    { profile_id: partner.id, friend_id: me.id, created_at: now },
    { profile_id: me.id, friend_id: sarah.id, created_at: now },
    { profile_id: me.id, friend_id: anya.id, created_at: now },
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
