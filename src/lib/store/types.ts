import type {
  Activity,
  Budget,
  Expense,
  ExpenseShare,
  ExpenseSource,
  Friendship,
  Group,
  GroupMember,
  ImportBatch,
  MerchantRule,
  PaymentMethod,
  Profile,
  SplitMethod,
  StatementTxn,
} from '../types'

/** Everything the app needs to render, loaded in one go. */
export interface Snapshot {
  profiles: Profile[]
  friendships: Friendship[]
  groups: Group[]
  members: GroupMember[]
  expenses: Expense[]
  shares: ExpenseShare[]
  activity: Activity[]
  rules: MerchantRule[]
  batches: ImportBatch[]
  statementTxns: StatementTxn[]
  paymentMethods: PaymentMethod[]
  budgets: Budget[]
}

export const EMPTY_SNAPSHOT: Snapshot = {
  profiles: [],
  friendships: [],
  groups: [],
  members: [],
  expenses: [],
  shares: [],
  activity: [],
  rules: [],
  batches: [],
  statementTxns: [],
  paymentMethods: [],
  budgets: [],
}

/**
 * One atomic set of changes. This is exactly the JSON the `acct_bulk_write` Postgres
 * function receives, so a save is either fully applied or not at all.
 */
export interface WriteBatch {
  profiles?: Profile[]
  groups?: Group[]
  members?: GroupMember[]
  members_delete?: { group_id: string; profile_id: string }[]
  friendships?: Friendship[]
  expenses_insert?: Expense[]
  /** Full rows for the editable fields; the id selects the row. */
  expenses_update?: Expense[]
  /** Expense ids whose shares are replaced by `shares_insert`. */
  shares_delete?: string[]
  shares_insert?: ExpenseShare[]
  activity?: Activity[]
  batches?: ImportBatch[]
  statement_txns?: StatementTxn[]
  rules?: MerchantRule[]
  rules_delete?: string[]
  payment_methods?: PaymentMethod[]
  payment_methods_delete?: string[]
  /** Monthly limits per category, replaced by category. */
  budgets?: Budget[]
  budgets_delete?: string[]
}

export interface AuthUser {
  id: string
  email: string
}

export interface AuthResult {
  error?: string
  /** Sign-up worked but Supabase wants the e-mail confirmed first. */
  needsConfirmation?: boolean
}

export interface Storage {
  readonly mode: 'supabase' | 'demo'
  getSession(): Promise<AuthUser | null>
  onSessionChange(cb: (user: AuthUser | null) => void): () => void
  signIn(email: string, password: string): Promise<AuthResult>
  signUp(email: string, password: string): Promise<AuthResult>
  signOut(): Promise<void>
  load(): Promise<Snapshot>
  write(batch: WriteBatch): Promise<Record<string, number>>
  claimProfile(name: string, avatarColor: string, avatarEmoji: string | null): Promise<string>
  /** Stores a receipt photo for an expense and returns the path to show it by later. */
  saveReceipt(expenseId: string, file: Blob): Promise<string>
  /** A URL the browser can display the receipt at. Short-lived for cloud storage. */
  receiptUrl(path: string): Promise<string | null>
  deleteReceipt(path: string): Promise<void>
  /** Called when another device changed something. */
  subscribe(onChange: () => void): () => void
}

export interface PayerInput {
  profile_id: string
  /** cents */
  amount: number
}

/** What the add-expense form produces. */
export interface ExpenseInput {
  /** Set when editing. */
  id?: string
  /** Pre-assigned id for a new expense, so imports can link statement lines to it. */
  new_id?: string
  group_id: string | null
  description: string
  amountCents: number
  currency: string
  category: string
  date: string
  participants: string[]
  payers: PayerInput[]
  method: SplitMethod
  values?: Record<string, number>
  is_payment?: boolean
  notes?: string | null
  source?: ExpenseSource
  import_batch_id?: string | null
  /** Imports set this so the activity feed shows the real date. */
  created_at?: string
  /** Which way of paying was used (an id from the payment methods list). */
  payment_method_id?: string | null
  /** A receipt photo to attach, replacing any existing one. */
  receipt?: Blob | null
  /** Remove the receipt that is attached now. */
  removeReceipt?: boolean
}
