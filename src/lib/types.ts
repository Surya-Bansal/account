// Domain types. These mirror the `acct_*` tables in supabase/schema.sql one-to-one.
// Money is stored as plain numbers (e.g. 151.73) and converted to integer cents for all maths.

export type GroupKind = 'home' | 'trip' | 'other'
export type SplitMethod = 'equal' | 'exact' | 'percent' | 'shares'
export type ExpenseSource = 'manual' | 'csv_import' | 'statement_import'

/** How an expense was settled: physical cash, or a card / bank account. */
export type PaymentKind = 'cash' | 'card'

/** One way of paying that the household uses — "Cash", "Scotiabank", "Rogers card"… */
export interface PaymentMethod {
  id: string
  label: string
  kind: PaymentKind
  color: string
  sort_order: number
  archived_at: string | null
  created_by: string | null
  created_at: string
}

/** A monthly limit for one category, e.g. Groceries $600. */
export interface Budget {
  category: string
  /** dollars per month */
  monthly_amount: number
  updated_by: string | null
  updated_at: string
}

/**
 * The household's own changes to the category list: a category it added, or one of the app's
 * built-ins that it removed. Expenses carry a category by name, so the name is the key.
 */
export interface Category {
  name: string
  /** null for a built-in one: it keeps the colour and icon the app gives it. */
  color: string | null
  icon: string | null
  /** Set when the category has been removed from the picker. */
  archived_at: string | null
  created_by: string | null
  created_at: string
}

/** Someone who has been invited to sign in. Until they do, there is no profile for them. */
export interface AllowedEmail {
  /** Stored in lower case. */
  email: string
  name: string
  avatar_color: string
  avatar_emoji: string | null
  default_currency: string
}

export type BackupKind = 'auto' | 'manual'

/** One saved copy of everything, as listed in the app (the rows themselves are not loaded with it). */
export interface BackupInfo {
  id: string
  /** 'auto' is the weekly copy; 'manual' is one someone asked for, or the one made before a restore. */
  kind: BackupKind
  label: string | null
  created_at: string
  created_by: string | null
  size_bytes: number
  expense_count: number
}

export type ActivityKind =
  | 'expense_added'
  | 'expense_edited'
  | 'expense_deleted'
  | 'payment_added'
  | 'payment_edited'
  | 'payment_deleted'
  | 'group_created'
  | 'group_edited'
  | 'member_added'
  | 'member_removed'
  | 'friend_added'
  | 'profile_updated'
  | 'import_completed'
  | 'person_invited'
  | 'person_uninvited'
  | 'person_removed'
  | 'person_restored'
  | 'backup_created'
  | 'backup_restored'

export interface Profile {
  id: string
  /** Supabase auth user id for people who can sign in; null for friends tracked on their behalf. */
  user_id: string | null
  name: string
  email: string | null
  avatar_color: string
  avatar_emoji: string | null
  default_currency: string
  created_by: string | null
  archived_at: string | null
  created_at: string
}

export interface Group {
  id: string
  name: string
  description: string | null
  kind: GroupKind
  emoji: string | null
  color: string | null
  created_by: string | null
  archived_at: string | null
  created_at: string
}

export interface GroupMember {
  group_id: string
  profile_id: string
  joined_at: string
  added_by: string | null
}

export interface Friendship {
  profile_id: string
  friend_id: string
  created_at: string
}

export interface Expense {
  id: string
  /** null for an expense shared directly with friends (no group). */
  group_id: string | null
  description: string
  notes: string | null
  amount: number
  currency: string
  category: string
  expense_date: string
  /** Primary payer. When several people paid, their shares carry the individual `paid` amounts. */
  payer_profile_id: string
  is_payment: boolean
  split_method: SplitMethod
  source: ExpenseSource
  import_batch_id: string | null
  /** How it was paid (cash or a particular card), if it was recorded. */
  payment_method_id: string | null
  /** Where the attached receipt photo is stored, if there is one. */
  receipt_path: string | null
  created_by: string | null
  created_at: string
  updated_at: string
  deleted_at: string | null
}

export interface ExpenseShare {
  expense_id: string
  profile_id: string
  paid: number
  owed: number
}

export interface Activity {
  id: string
  kind: ActivityKind
  actor_profile_id: string | null
  group_id: string | null
  expense_id: string | null
  target_profile_id: string | null
  detail: Record<string, unknown> | null
  created_at: string
}

export interface MerchantRule {
  id: string
  /** Normalised merchant key the statement line is matched on, e.g. "COSTCO". */
  key: string
  /** Raw statement descriptors this rule has been learned from. */
  match_names: string[]
  description: string
  category: string | null
  group_id: string | null
  payer_profile_id: string | null
  /** Ignore rules hide matching lines (transfers, card payments, fees) by default. */
  ignore: boolean
  use_count: number
  created_by: string | null
  last_used_at: string | null
  created_at: string
  updated_at: string
}

export interface ImportBatch {
  id: string
  kind: 'csv' | 'statement'
  file_name: string
  /** Detected source, e.g. "scotiabank", "cibc", "pdf", "csv". */
  source: string
  account_label: string | null
  payer_profile_id: string | null
  group_id: string | null
  total_rows: number
  imported_rows: number
  skipped_rows: number
  note: string | null
  created_by: string | null
  created_at: string
}

/** One line of an imported statement, used to skip lines that were already imported. */
export interface StatementTxn {
  id: string
  fingerprint: string
  expense_id: string | null
  batch_id: string
  txn_date: string | null
  description: string
  amount: number
  created_at: string
}
