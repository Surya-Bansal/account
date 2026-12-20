import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Activity, AllowedEmail, BackupInfo, BackupKind, Budget, Category, Expense, ExpenseShare, Friendship, Group, GroupMember, ImportBatch, MerchantRule, PaymentMethod, Profile, StatementTxn } from '../types'
import type { BackupData } from '../backup'
import { type AccessStatus, type AuthResult, type AuthUser, type Snapshot, type Storage, type WriteBatch } from './types'
import { newId } from '../id'

interface ExpenseRow extends Expense {
  shares?: ExpenseShare[]
}

/** Untyped rows are what supabase-js gives us without generated database types. */
type Rows = { data: unknown; error: { message: string; code?: string } | null }[]

const RECEIPT_BUCKET = 'acct_receipts'
/** Signed receipt links last an hour; they are reused until ten minutes before that. */
const RECEIPT_URL_SECONDS = 3600
const RECEIPT_URL_REUSE_MS = 50 * 60 * 1000
/** What the list of backups needs; the rows themselves stay in the database until they are wanted. */
const BACKUP_COLUMNS = 'id, kind, label, created_at, created_by, size_bytes, expense_count'

function fail(message: string): never {
  throw new Error(message)
}

/** Live backend: Supabase (auth + Postgres tables prefixed acct_). */
export class SupabaseStorage implements Storage {
  readonly mode = 'supabase' as const
  private client: SupabaseClient
  private receiptUrls = new Map<string, { url: string; expires: number }>()

  constructor(url: string, anonKey: string) {
    this.client = createClient(url, anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  }

  async getSession(): Promise<AuthUser | null> {
    const { data } = await this.client.auth.getSession()
    return toUser(data.session?.user ?? null)
  }

  onSessionChange(cb: (user: AuthUser | null) => void): () => void {
    const { data } = this.client.auth.onAuthStateChange((_event, session) => cb(toUser(session?.user ?? null)))
    return () => data.subscription.unsubscribe()
  }

  async signIn(email: string, password: string): Promise<AuthResult> {
    try {
      const { error } = await this.client.auth.signInWithPassword({ email, password })
      return error ? { error: friendlyAuthError(error.message) } : {}
    } catch (e) {
      return { error: friendlyAuthError(e instanceof Error ? e.message : String(e)) }
    }
  }

  async signUp(email: string, password: string): Promise<AuthResult> {
    try {
      const { data, error } = await this.client.auth.signUp({ email, password })
      if (error) return { error: friendlyAuthError(error.message) }
      // No session back means Supabase sent a confirmation e-mail first.
      return data.session ? {} : { needsConfirmation: true }
    } catch (e) {
      return { error: friendlyAuthError(e instanceof Error ? e.message : String(e)) }
    }
  }

  async signOut(): Promise<void> {
    await this.client.auth.signOut()
  }

  async load(): Promise<Snapshot> {
    const db = this.client
    const results: Rows = await Promise.all([
      db.from('acct_profiles').select('*').order('created_at'),
      db.from('acct_friendships').select('*'),
      db.from('acct_groups').select('*').order('created_at'),
      db.from('acct_group_members').select('*'),
      db
        .from('acct_expenses')
        .select('*, shares:acct_expense_shares(*)')
        .is('deleted_at', null)
        .order('expense_date', { ascending: false })
        .limit(8000),
      db.from('acct_activity').select('*').order('created_at', { ascending: false }).limit(500),
      db.from('acct_merchant_rules').select('*').order('key'),
      db.from('acct_import_batches').select('*').order('created_at', { ascending: false }).limit(200),
      db.from('acct_statement_txns').select('*').limit(20000),
      db.from('acct_payment_methods').select('*').order('sort_order'),
      db.from('acct_budgets').select('*').order('category'),
      db.from('acct_allowed_emails').select('*').order('email'),
    ])
    const failed = results.find((r) => r.error)
    if (failed?.error) {
      const { message, code } = failed.error
      if (/relation .* does not exist|Could not find the table|PGRST205/i.test(message)) {
        fail('The database tables are not installed yet (or need updating). Run supabase/schema.sql in the Supabase SQL editor, then reload this page.')
      }
      if (code === 'PGRST301' || /JWT|token/i.test(message)) fail('Your session has expired. Please sign in again.')
      fail(`Could not load your data: ${message}`)
    }
    const [profiles, friendships, groups, members, expenseRows, activity, rules, batches, txns, paymentMethods, budgets, allowedEmails] = results.map((r) => (r.data ?? []) as unknown[])
    const rows = expenseRows as ExpenseRow[]
    const expenses: Expense[] = rows.map(({ shares: _shares, ...e }) => ({ ...e, currency: e.currency.trim() }))
    const shares: ExpenseShare[] = rows.flatMap((e) => e.shares ?? [])
    // The backups and the categories are asked for separately, so that a database from before they
    // existed still opens.
    const backups = await this.client.from('acct_backups').select(BACKUP_COLUMNS).order('created_at', { ascending: false })
    const categories = await this.client.from('acct_categories').select('*').order('name')
    return {
      profiles: profiles as Profile[],
      allowedEmails: allowedEmails as AllowedEmail[],
      friendships: friendships as Friendship[],
      groups: groups as Group[],
      members: members as GroupMember[],
      expenses,
      shares,
      activity: activity as Activity[],
      rules: rules as MerchantRule[],
      batches: batches as ImportBatch[],
      statementTxns: txns as StatementTxn[],
      paymentMethods: paymentMethods as PaymentMethod[],
      budgets: budgets as Budget[],
      categories: (categories.data ?? []) as Category[],
      backups: (backups.data ?? []) as unknown as BackupInfo[],
    }
  }

  async loadBackups(): Promise<BackupInfo[]> {
    const { data, error } = await this.client.from('acct_backups').select(BACKUP_COLUMNS).order('created_at', { ascending: false })
    if (error) fail(friendlyBackupError(error.message))
    return (data ?? []) as unknown as BackupInfo[]
  }

  async createBackup(kind: BackupKind, label?: string): Promise<BackupInfo | null> {
    const { data, error } = await this.client.rpc('acct_backup_create', { p_kind: kind, p_label: label ?? null })
    if (error) fail(friendlyBackupError(error.message))
    // null: skipped, because a copy was made this week or nothing changed since the newest one.
    if (!data) return null
    return (await this.loadBackups()).find((b) => b.id === String(data)) ?? null
  }

  async restoreBackup(id: string): Promise<void> {
    const { data, error } = await this.client.from('acct_backups').select('data').eq('id', id).single()
    if (error) fail('That copy is no longer there. Close this screen and open it again to see the current list.')
    await this.restoreContents((data as { data: BackupData }).data, 'stored')
  }

  async backupContents(id: string): Promise<BackupData> {
    const { data, error } = await this.client.from('acct_backups').select('data').eq('id', id).single()
    if (error) fail('That copy is no longer there. Close this screen and open it again to see the current list.')
    return (data as { data: BackupData }).data
  }

  /** `source` is only noted in the activity feed: whether a stored copy or a saved file was used. */
  async restoreContents(contents: BackupData, source: 'stored' | 'file' = 'file'): Promise<void> {
    const { error } = await this.client.rpc('acct_backup_restore', { p_data: contents, p_source: source })
    if (error) fail(friendlyBackupError(error.message))
  }

  async write(batch: WriteBatch): Promise<Record<string, number>> {
    const { data, error } = await this.client.rpc('acct_bulk_write', { p_payload: batch })
    if (error) fail(friendlyWriteError(error.message))
    const result = (data ?? {}) as Record<string, number>
    // A database that still runs an earlier version of the script quietly ignores keys it doesn't know,
    // so a change would look saved and then be gone at the next load. Every key sent comes back counted.
    if (Object.keys(batch).some((k) => !(k in result))) {
      fail('The database needs updating for this. Run supabase/schema.sql in the Supabase SQL editor, reload this page, then try again.')
    }
    return result
  }

  async claimProfile(name: string, avatarColor: string, avatarEmoji: string | null): Promise<string> {
    const { data, error } = await this.client.rpc('acct_claim_profile', { p_name: name, p_avatar_color: avatarColor, p_avatar_emoji: avatarEmoji })
    if (error) fail(friendlyWriteError(error.message))
    return String(data)
  }

  async accessStatus(): Promise<AccessStatus> {
    const { data, error } = await this.client.rpc('acct_access_status')
    if (error) return 'unknown'
    return data === 'member' || data === 'invited' || data === 'removed' || data === 'none' ? data : 'unknown'
  }

  /** Uploads a (already shrunk) receipt photo to the private bucket and returns its path. */
  async saveReceipt(expenseId: string, file: Blob): Promise<string> {
    const extension = file.type === 'image/jpeg' ? 'jpg' : file.type === 'image/png' ? 'png' : 'webp'
    const path = `${expenseId}/${newId()}.${extension}`
    const { error } = await this.client.storage.from(RECEIPT_BUCKET).upload(path, file, { contentType: file.type, upsert: false })
    if (error) fail(friendlyReceiptError(error.message))
    return path
  }

  async receiptUrl(path: string): Promise<string | null> {
    const cached = this.receiptUrls.get(path)
    if (cached && cached.expires > Date.now()) return cached.url
    const { data, error } = await this.client.storage.from(RECEIPT_BUCKET).createSignedUrl(path, RECEIPT_URL_SECONDS)
    if (error) {
      // A photo that is gone (or from before the bucket existed) simply shows as missing.
      if (/not found|404/i.test(error.message)) return null
      fail(friendlyReceiptError(error.message))
    }
    const url = data?.signedUrl ?? null
    if (url) this.receiptUrls.set(path, { url, expires: Date.now() + RECEIPT_URL_REUSE_MS })
    return url
  }

  async deleteReceipt(path: string): Promise<void> {
    this.receiptUrls.delete(path)
    const { error } = await this.client.storage.from(RECEIPT_BUCKET).remove([path])
    if (error && !/not found|404/i.test(error.message)) fail(friendlyReceiptError(error.message))
  }

  /** Reloads shortly after any table changes, so two people see each other's edits. */
  subscribe(onChange: () => void): () => void {
    let timer: ReturnType<typeof setTimeout> | null = null
    const debounced = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => onChange(), 600)
    }
    const tables = ['acct_expenses', 'acct_expense_shares', 'acct_activity', 'acct_profiles', 'acct_groups', 'acct_group_members', 'acct_merchant_rules', 'acct_payment_methods', 'acct_budgets', 'acct_allowed_emails']
    let channel = this.client.channel('acct-live')
    for (const table of tables) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, debounced)
    }
    channel.subscribe()
    return () => {
      if (timer) clearTimeout(timer)
      void this.client.removeChannel(channel)
    }
  }
}

function toUser(user: { id: string; email?: string } | null): AuthUser | null {
  return user ? { id: user.id, email: user.email ?? '' } : null
}

function friendlyAuthError(message: string): string {
  if (/failed to fetch|fetch failed|networkerror|network request failed|load failed/i.test(message)) {
    return 'Couldn’t reach the server. Check your internet connection and try again.'
  }
  if (/Invalid login credentials/i.test(message)) return 'Wrong e-mail or password.'
  if (/Email not confirmed/i.test(message)) return 'Please confirm your e-mail address first — check your inbox.'
  if (/already registered|already been registered/i.test(message)) return 'That e-mail is already registered. Try signing in instead.'
  if (/rate limit|too many/i.test(message)) return 'Too many attempts — wait a minute and try again.'
  if (/Database error saving new user|invited household members/i.test(message)) {
    return 'This e-mail hasn’t been invited. Ask someone in the household to invite it from the People page, then try again.'
  }
  return message
}

function friendlyWriteError(message: string): string {
  if (/JWT|token|sign(ed)? in/i.test(message)) return 'Your session has expired. Please sign in again.'
  if (/household members/i.test(message)) return 'This account is not part of the household, so it can’t make changes.'
  return `Could not save: ${message}`
}

function friendlyBackupError(message: string): string {
  if (/PGRST202|Could not find the (function|table)|relation .* does not exist|PGRST205/i.test(message)) {
    return 'The database needs updating for backups. Run supabase/schema.sql in the Supabase SQL editor, reload this page, then try again.'
  }
  if (/not an Accounts backup/i.test(message)) return 'That file is not an Accounts backup.'
  if (/JWT|token|sign(ed)? in/i.test(message)) return 'Your session has expired. Please sign in again.'
  return `The backup could not be used: ${message}`
}

function friendlyReceiptError(message: string): string {
  if (/bucket not found|not found|404/i.test(message)) {
    return 'Receipt storage is not set up yet. Run supabase/schema.sql in the Supabase SQL editor, then try again.'
  }
  if (/JWT|token|sign(ed)? in/i.test(message)) return 'Your session has expired. Please sign in again.'
  if (/payload too large|413|too large|exceeds/i.test(message)) return 'That receipt photo is too big to upload.'
  if (/mime|content.type|unsupported/i.test(message)) return 'Receipts need to be JPEG, PNG or WebP photos.'
  return `Could not save the receipt: ${message}`
}
