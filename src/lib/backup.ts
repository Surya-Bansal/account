import type { Activity, AllowedEmail, BackupInfo, Budget, Category, Expense, ExpenseShare, Friendship, Group, GroupMember, ImportBatch, MerchantRule, PaymentMethod, Profile, StatementTxn } from './types'
import type { Snapshot } from './store/types'
import { dayKey, formatDate } from './dates'

/** Everything a backup holds: the rows of every table, under the keys the app's own snapshots use. */
export interface BackupData {
  format: 1
  taken_at: string
  profiles: Profile[]
  allowed_emails: AllowedEmail[]
  friendships: Friendship[]
  groups: Group[]
  members: GroupMember[]
  expenses: Expense[]
  shares: ExpenseShare[]
  activity: Activity[]
  rules: MerchantRule[]
  batches: ImportBatch[]
  statement_txns: StatementTxn[]
  payment_methods: PaymentMethod[]
  budgets: Budget[]
  categories: Category[]
}

export const BACKUP_KEYS = [
  'profiles',
  'allowed_emails',
  'friendships',
  'groups',
  'members',
  'expenses',
  'shares',
  'activity',
  'rules',
  'batches',
  'statement_txns',
  'payment_methods',
  'budgets',
  'categories',
] as const satisfies readonly (keyof BackupData)[]

/** How often a copy is made by itself: the first time the app is opened after this long. */
export const BACKUP_EVERY_MS = 7 * 24 * 60 * 60 * 1000

/** The newest copy is older than a week (or there is none). */
export function isBackupDue(backups: BackupInfo[], now = Date.now()): boolean {
  const dates = backups.map((b) => Date.parse(b.created_at)).filter(Number.isFinite)
  return dates.length === 0 || now - Math.max(...dates) >= BACKUP_EVERY_MS
}

export function toBackupData(data: Snapshot, takenAt = new Date().toISOString()): BackupData {
  return {
    format: 1,
    taken_at: takenAt,
    profiles: data.profiles,
    allowed_emails: data.allowedEmails,
    friendships: data.friendships,
    groups: data.groups,
    members: data.members,
    expenses: data.expenses,
    shares: data.shares,
    activity: data.activity,
    rules: data.rules,
    batches: data.batches,
    statement_txns: data.statementTxns,
    payment_methods: data.paymentMethods,
    budgets: data.budgets,
    categories: data.categories,
  }
}

/** The rows of a backup, arranged as the app keeps them. The list of backups itself is not part of it. */
export function fromBackupData(data: BackupData): Omit<Snapshot, 'backups'> {
  return {
    profiles: data.profiles,
    allowedEmails: data.allowed_emails,
    friendships: data.friendships,
    groups: data.groups,
    members: data.members,
    expenses: data.expenses,
    shares: data.shares,
    activity: data.activity,
    rules: data.rules,
    batches: data.batches,
    statementTxns: data.statement_txns,
    paymentMethods: data.payment_methods,
    budgets: data.budgets,
    categories: data.categories ?? [],
  }
}

const NOT_A_BACKUP = 'That file is not an Accounts backup.'

/** Reads a saved backup file. Throws, with a plain message, when it is not one. */
export function parseBackupFile(text: string): BackupData {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error(NOT_A_BACKUP)
  }
  if (!parsed || typeof parsed !== 'object') throw new Error(NOT_A_BACKUP)
  const data = parsed as Record<string, unknown>
  if (data.format !== 1) throw new Error(NOT_A_BACKUP)
  for (const key of BACKUP_KEYS) {
    // A copy from before categories could be added and removed has no list of them.
    if (key === 'categories' && data[key] === undefined) {
      data.categories = []
      continue
    }
    const rows = data[key]
    if (!Array.isArray(rows) || rows.some((r) => !r || typeof r !== 'object' || Array.isArray(r))) throw new Error(NOT_A_BACKUP)
  }
  return data as unknown as BackupData
}

/**
 * Whether two backups hold the same thing. The activity log is left out of it, as the database
 * does: saving a backup writes to the log, which must not make the next weekly copy look due.
 */
export function sameContents(a: BackupData, b: BackupData): boolean {
  return BACKUP_KEYS.filter((k) => k !== 'activity').every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]))
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function backupFileName(iso: string): string {
  return `accounts-backup-${dayKey(iso)}.json`
}

/** "December 19, 2026, 6:54 a.m." (medium: "Dec 19, 2026, 6:54 a.m."): copies are told apart by time of day as well as day. */
export function backupWhen(iso: string | undefined, style: 'long' | 'medium' = 'long'): string {
  if (!iso || Number.isNaN(Date.parse(iso))) return 'an unknown date'
  const at = new Date(iso).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' })
  return `${formatDate(dayKey(iso), style)}, ${at}`
}

/** Offers a file to be saved in the downloads folder. */
export function saveFile(file: Blob, name: string): void {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** What a copy is called in the list. */
export function backupTitle(info: Pick<BackupInfo, 'kind' | 'label'>): string {
  if (info.kind === 'auto') return 'Weekly copy'
  return info.label ?? 'Saved by hand'
}
