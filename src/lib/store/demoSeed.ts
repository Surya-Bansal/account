import type { AllowedEmail, Budget, Expense, ExpenseShare, Group, GroupMember, MerchantRule, PaymentMethod, Profile } from '../types'
import { addDays, todayISO } from '../dates'
import { fromCents, toCents } from '../money'
import { newId } from '../id'

export const DEMO_SURYA = 'demo-surya'
export const DEMO_SAHI = 'demo-sahi'
export const DEMO_DEV = 'demo-dev'
export const DEMO_HOME = 'demo-group-home'
export const DEMO_TRIP = 'demo-group-trip'

// The same fixed ids the database script uses for its starting list.
export const METHOD_CASH = 'a0000000-0000-4000-8000-000000000001'
export const METHOD_SCOTIA = 'a0000000-0000-4000-8000-000000000002'
export const METHOD_PC = 'a0000000-0000-4000-8000-000000000003'
export const METHOD_COSTCO = 'a0000000-0000-4000-8000-000000000004'
export const METHOD_WALMART = 'a0000000-0000-4000-8000-000000000005'
export const METHOD_ROGERS = 'a0000000-0000-4000-8000-000000000006'

/**
 * Who the sample data is shown as: the person signed in. The local demo and the guest view of
 * the sign-in page share everything else — the same ids, people and expenses.
 */
export interface DemoCast {
  me: { name: string; email: string }
}
export const DEMO_CAST: DemoCast = { me: { name: 'Surya', email: 'surya@example.com' } }
/** "Continue as guest" opens the sample as this person. */
export const GUEST_CAST: DemoCast = { me: { name: 'Jane Doe', email: 'jane@example.com' } }

const firstName = (cast: DemoCast): string => cast.me.name.trim().split(/\s+/)[0]!

const DAY_MS = 24 * 60 * 60 * 1000

const at = (daysAgo: number, hour = 18) => `${addDays(todayISO(), -daysAgo)}T${String(hour).padStart(2, '0')}:${String((daysAgo * 7) % 60).padStart(2, '0')}:00.000Z`

/** How many days ago the given day of the month was, counting back `monthsBack` months. */
function daysAgoOn(monthsBack: number, day: number): number {
  const now = new Date()
  const date = new Date(now.getFullYear(), now.getMonth() - monthsBack, day)
  return Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - date.getTime()) / DAY_MS)
}

/**
 * Sample data for demo mode and for guests. Every person, expense and amount here is invented
 * for the demo — it must stay that way, because this file ships in the public app bundle.
 */
export function buildDemoProfiles(cast: DemoCast = DEMO_CAST): Profile[] {
  return [
    { id: DEMO_SURYA, user_id: 'demo-user', name: cast.me.name, email: cast.me.email, avatar_color: '#3b82f6', avatar_emoji: null, default_currency: 'CAD', created_by: null, archived_at: null, created_at: at(400) },
    { id: DEMO_SAHI, user_id: 'demo-user-2', name: 'Sahi', email: 'sahi@example.com', avatar_color: '#ec4899', avatar_emoji: null, default_currency: 'CAD', created_by: null, archived_at: null, created_at: at(400) },
    { id: DEMO_DEV, user_id: null, name: 'Dev', email: null, avatar_color: '#10b981', avatar_emoji: null, default_currency: 'CAD', created_by: DEMO_SURYA, archived_at: null, created_at: at(300) },
  ]
}

/** The two sample accounts may sign in; Dev is only a friend. */
export function buildDemoAllowedEmails(cast: DemoCast = DEMO_CAST): AllowedEmail[] {
  return [
    { email: 'sahi@example.com', name: 'Sahi', avatar_color: '#ec4899', avatar_emoji: null, default_currency: 'CAD' },
    { email: cast.me.email, name: cast.me.name, avatar_color: '#3b82f6', avatar_emoji: null, default_currency: 'CAD' },
  ]
}

export function buildDemoGroups(): Group[] {
  return [
    { id: DEMO_HOME, name: 'Home expenses', description: 'Rent, groceries and everything for the apartment', kind: 'home', emoji: '🏠', color: '#6366f1', created_by: DEMO_SURYA, archived_at: null, created_at: at(400) },
    { id: DEMO_TRIP, name: 'Camping trip', description: 'Long weekend with Dev', kind: 'trip', emoji: '🏔️', color: '#0ea5e9', created_by: DEMO_SAHI, archived_at: null, created_at: at(60) },
  ]
}

export function buildDemoMembers(): GroupMember[] {
  const join = (group_id: string, profile_id: string): GroupMember => ({ group_id, profile_id, joined_at: at(400), added_by: DEMO_SURYA })
  return [join(DEMO_HOME, DEMO_SURYA), join(DEMO_HOME, DEMO_SAHI), join(DEMO_TRIP, DEMO_SURYA), join(DEMO_TRIP, DEMO_SAHI), join(DEMO_TRIP, DEMO_DEV)]
}

export function buildDemoPaymentMethods(): PaymentMethod[] {
  const rows: [id: string, label: string, kind: 'cash' | 'card', color: string, sortOrder: number][] = [
    [METHOD_CASH, 'Cash', 'cash', '#64748b', 1],
    [METHOD_SCOTIA, 'Scotiabank', 'card', '#dc2626', 2],
    [METHOD_PC, 'PC', 'card', '#16a34a', 3],
    [METHOD_COSTCO, 'Costco CIBC', 'card', '#ea580c', 4],
    [METHOD_WALMART, 'Walmart', 'card', '#2563eb', 5],
    [METHOD_ROGERS, 'Rogers card', 'card', '#7c3aed', 6],
  ]
  return rows.map(([id, label, kind, color, sort_order]) => ({ id, label, kind, color, sort_order, archived_at: null, created_by: DEMO_SURYA, created_at: at(300) }))
}

export function buildDemoBudgets(): Budget[] {
  return [
    { category: 'Groceries', monthly_amount: 650, updated_by: DEMO_SURYA, updated_at: at(120) },
    { category: 'Dining out', monthly_amount: 250, updated_by: DEMO_SAHI, updated_at: at(90) },
    { category: 'Gas/fuel', monthly_amount: 120, updated_by: DEMO_SURYA, updated_at: at(60) },
  ]
}

type Seed = [daysAgo: number, description: string, category: string, dollars: number, payer: string, group: string | null, owedBy: Record<string, number> | null, method?: string]

// [days ago, description ({me} is the signed-in person's first name), category, amount, payer, group, custom split (owed dollars per person), how it was paid]
const SEED: Seed[] = [
  [2, 'Grocery run', 'Groceries', 96.4, DEMO_SURYA, DEMO_HOME, null, METHOD_PC],
  [3, 'Pharmacy', 'Pharmacy', 18.75, DEMO_SAHI, DEMO_HOME, null, METHOD_SCOTIA],
  [5, 'Movie night', 'Movies', 32.99, DEMO_SURYA, DEMO_HOME, null, METHOD_ROGERS],
  [11, 'Thai takeout', 'Dining out', 41.6, DEMO_SURYA, DEMO_HOME, null, METHOD_SCOTIA],
  [14, 'Hardware store', 'Home improvement', 63.25, DEMO_SAHI, DEMO_HOME, null, METHOD_WALMART],
  [20, 'Grocery run', 'Groceries', 112.38, DEMO_SAHI, DEMO_HOME, null, METHOD_PC],
  [23, 'Coffee beans', 'Groceries', 19.99, DEMO_SURYA, DEMO_HOME, null, METHOD_PC],
  [35, 'Grocery run', 'Groceries', 88.47, DEMO_SURYA, DEMO_HOME, null, METHOD_PC],
  [40, 'Bus passes', 'Bus/train', 60, DEMO_SAHI, DEMO_HOME, null, METHOD_CASH],
  [45, 'Cleaning supplies', 'Household supplies', 12.89, DEMO_SURYA, DEMO_HOME, null, METHOD_WALMART],
  [52, 'Kitchen table', 'Furniture', 249.99, DEMO_SURYA, DEMO_HOME, { [DEMO_SAHI]: 0 }, METHOD_ROGERS],
  [58, 'Grocery run', 'Groceries', 134.2, DEMO_SAHI, DEMO_HOME, null, METHOD_PC],
  [70, 'Car wash', 'Car', 21.95, DEMO_SURYA, DEMO_HOME, null, METHOD_CASH],
  [76, 'Grocery run', 'Groceries', 101.73, DEMO_SURYA, DEMO_HOME, null, METHOD_PC],
  [85, 'Dinner out', 'Dining out', 76.45, DEMO_SAHI, DEMO_HOME, null, METHOD_SCOTIA],
  [110, 'Bookshelf', 'Furniture', 129.99, DEMO_SAHI, DEMO_HOME, null, METHOD_WALMART],
  [120, 'Grocery run', 'Groceries', 94.12, DEMO_SURYA, DEMO_HOME, null, METHOD_PC],
  [130, 'Winter jackets', 'Clothing', 210, DEMO_SURYA, DEMO_HOME, null, METHOD_ROGERS],
  [160, 'Grocery run', 'Groceries', 117.6, DEMO_SAHI, DEMO_HOME, null, METHOD_PC],
  [75, 'Campsite fees', 'Lodging', 128, DEMO_SURYA, DEMO_TRIP, null, METHOD_SCOTIA],
  [74, 'Groceries', 'Groceries', 84.35, DEMO_SAHI, DEMO_TRIP, null, METHOD_PC],
  [73, 'Gas', 'Gas/fuel', 58.7, DEMO_SURYA, DEMO_TRIP, null, METHOD_COSTCO],
  [72, 'Canoe rental', 'Outdoor activities', 140, DEMO_SAHI, DEMO_TRIP, null, METHOD_ROGERS],
  [66, 'Dev paid Sahi', 'Payment', 60, DEMO_DEV, DEMO_TRIP, { [DEMO_SAHI]: 60 }],
  [25, 'Concert tickets', 'Entertainment - Other', 90, DEMO_SURYA, null, { [DEMO_DEV]: 45 }, METHOD_ROGERS],
  [49, 'Birthday dinner', 'Dining out', 72, DEMO_DEV, null, { [DEMO_SURYA]: 36 }],
  [64, 'Dev paid {me}', 'Payment', 45, DEMO_DEV, null, { [DEMO_SURYA]: 45 }],
]

// Regular monthly bills, one of each per month for the last seven months, so the Overview has
// "regular bills" to recognise. The electricity bill is every second month and is high this time.
const MONTHLY: [description: string, category: string, dollars: number, payer: string, day: number, method: string][] = [
  ['Rent', 'Home rent', 1850, DEMO_SAHI, 1, METHOD_SCOTIA],
  ['Internet', 'TV/Phone/Internet', 79.95, DEMO_SURYA, 5, METHOD_SCOTIA],
  ['Phone bill', 'Phone', 55, DEMO_SURYA, 7, METHOD_SCOTIA],
  ['Streaming', 'Streaming', 16.99, DEMO_SAHI, 12, METHOD_ROGERS],
]
for (let monthsBack = 0; monthsBack < 7; monthsBack++) {
  for (const [description, category, dollars, payer, day, method] of MONTHLY) {
    const daysAgo = daysAgoOn(monthsBack, day)
    if (daysAgo >= 0) SEED.push([daysAgo, description, category, dollars, payer, DEMO_HOME, null, method])
  }
  if (monthsBack % 2 === 0) {
    const daysAgo = daysAgoOn(monthsBack, 9)
    if (daysAgo >= 0) SEED.push([daysAgo, 'Electricity bill', 'Utilities', monthsBack === 0 ? 118.6 : [74.12, 69.8, 71.05][monthsBack / 2] ?? 74.12, DEMO_SAHI, DEMO_HOME, null, METHOD_SCOTIA])
  }
}

export function buildDemoExpenses(cast: DemoCast = DEMO_CAST): { expenses: Expense[]; shares: ExpenseShare[] } {
  const expenses: Expense[] = []
  const shares: ExpenseShare[] = []
  for (const [daysAgo, text, category, dollars, payer, group, owed, method] of SEED) {
    const id = newId()
    const description = text.replace('{me}', firstName(cast))
    const date = addDays(todayISO(), -daysAgo)
    const createdAt = at(daysAgo)
    const isPayment = category === 'Payment'
    expenses.push({
      id,
      group_id: group,
      description,
      notes: null,
      amount: dollars,
      currency: 'CAD',
      category,
      expense_date: date,
      payer_profile_id: payer,
      is_payment: isPayment,
      split_method: owed ? 'exact' : 'equal',
      source: 'manual',
      import_batch_id: null,
      payment_method_id: method ?? null,
      receipt_path: null,
      created_by: payer,
      created_at: createdAt,
      updated_at: createdAt,
      deleted_at: null,
    })
    let participants: string[]
    if (group === DEMO_HOME) participants = [DEMO_SURYA, DEMO_SAHI]
    else if (group === DEMO_TRIP) participants = [DEMO_SURYA, DEMO_SAHI, DEMO_DEV]
    else participants = [DEMO_SURYA, DEMO_DEV]
    if (isPayment) {
      const receiver = Object.keys(owed ?? {})[0]!
      shares.push({ expense_id: id, profile_id: payer, paid: dollars, owed: 0 })
      shares.push({ expense_id: id, profile_id: receiver, paid: 0, owed: dollars })
      continue
    }
    const total = toCents(dollars)
    const fixed = Object.entries(owed ?? {}).map(([pid, d]) => [pid, toCents(d)] as const)
    const rest = Math.max(0, total - fixed.reduce((s, [, c]) => s + c, 0))
    const others = participants.filter((p) => !fixed.some(([pid]) => pid === p))
    const each = others.length ? Math.floor(rest / others.length) : 0
    participants.forEach((pid) => {
      const fixedCents = fixed.find(([f]) => f === pid)?.[1]
      const isLast = pid === others[others.length - 1]
      const owedCents = fixedCents !== undefined ? fixedCents : isLast ? rest - each * (others.length - 1) : each
      shares.push({ expense_id: id, profile_id: pid, paid: pid === payer ? dollars : 0, owed: fromCents(owedCents) })
    })
  }
  return { expenses, shares }
}

export function buildDemoRules(): MerchantRule[] {
  return [
    { id: 'demo-rule-1', key: 'NOFRILLS', match_names: ['NOFRILLS #0453'], description: 'No Frills', category: 'Groceries', group_id: DEMO_HOME, payer_profile_id: DEMO_SURYA, ignore: false, use_count: 3, created_by: DEMO_SURYA, last_used_at: at(26), created_at: at(90), updated_at: at(26) },
    { id: 'demo-rule-2', key: 'COSTCO', match_names: ['COSTCO WHOLESALE #1234'], description: 'Costco run', category: 'Groceries', group_id: DEMO_HOME, payer_profile_id: null, ignore: false, use_count: 5, created_by: DEMO_SURYA, last_used_at: at(2), created_at: at(120), updated_at: at(2) },
    { id: 'demo-rule-3', key: 'PREAUTHORIZEDPAYMENT', match_names: ['PREAUTHORIZED PAYMENT'], description: 'Card payment', category: null, group_id: null, payer_profile_id: null, ignore: true, use_count: 2, created_by: DEMO_SURYA, last_used_at: at(15), created_at: at(60), updated_at: at(15) },
  ]
}
