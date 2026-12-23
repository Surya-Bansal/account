import type { AllowedEmail, Budget, Expense, ExpenseShare, Group, GroupMember, MerchantRule, PaymentMethod, Profile } from '../types'
import { addDays, monthKey, toISODate, todayISO } from '../dates'
import { fromCents, toCents } from '../money'
import { newId } from '../id'
import { PAYMENT_CATEGORY } from '../categories'

/**
 * The four people of the sample data, which both the local demo and "Continue as guest" show.
 * Everything here — people, expenses, amounts — is invented for the sample and must stay that
 * way, because this file ships in the public app bundle.
 */
export const DEMO_PEOPLE = {
  me: { id: 'demo-me', name: 'Jane Doe', email: 'jane@example.com', color: '#3b82f6', emoji: null },
  partner: { id: 'demo-partner', name: 'Surya B', email: 'surya.b@example.com', color: '#ec4899', emoji: null },
  sarah: { id: 'demo-sarah', name: 'Sarah H', email: 'sarah.h@example.com', color: '#10b981', emoji: '🌿' },
  anya: { id: 'demo-anya', name: 'Anya Z', email: null, color: '#f59e0b', emoji: '🧗' },
} as const

const ME = DEMO_PEOPLE.me.id
const PARTNER = DEMO_PEOPLE.partner.id
const SARAH = DEMO_PEOPLE.sarah.id
const ANYA = DEMO_PEOPLE.anya.id

export const DEMO_HOME = 'demo-group-home'
export const DEMO_TRIP = 'demo-group-trip'
export const DEMO_SKI = 'demo-group-ski'
export const DEMO_DINNER = 'demo-group-dinner'

/** Who shares what: the two at home, the three who read together, and all four together. */
const AT_HOME = [ME, PARTNER]
const ON_THE_TRIP = [ME, SARAH, ANYA]
const ALL_FOUR = [ME, PARTNER, SARAH, ANYA]

// The same fixed ids the database script uses for its starting list.
export const METHOD_CASH = 'a0000000-0000-4000-8000-000000000001'
export const METHOD_SCOTIA = 'a0000000-0000-4000-8000-000000000002'
export const METHOD_PC = 'a0000000-0000-4000-8000-000000000003'
export const METHOD_COSTCO = 'a0000000-0000-4000-8000-000000000004'
export const METHOD_WALMART = 'a0000000-0000-4000-8000-000000000005'
export const METHOD_ROGERS = 'a0000000-0000-4000-8000-000000000006'

const DAY_MS = 24 * 60 * 60 * 1000
/** How many months back the sample goes, so a whole year has something in every month. */
const MONTHS_OF_HISTORY = 12

const at = (daysAgo: number, hour = 18) => `${addDays(todayISO(), -daysAgo)}T${String(hour).padStart(2, '0')}:${String((daysAgo * 7) % 60).padStart(2, '0')}:00.000Z`

/**
 * A stable, irregular-looking number from the ones given. Nothing in the sample is left to
 * chance: the same day always builds the same sample.
 */
function stable(spread: number, ...parts: number[]): number {
  let h = 0x811c9dc5 ^ spread
  for (const p of parts) h = Math.imul(h ^ p, 0x01000193)
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}

/**
 * Which way the everyday purchases are spread over the year. Every number gives a sample that
 * is just as stable; this one is chosen so that no habit happens to fall into a rhythm the app
 * would take for a bill. `tests/demoSeed.test.ts` checks that over two years of days — if a
 * change to the lists above makes one appear, try other numbers here.
 */
const SPREAD = 10

/** How many days ago the given day of the month was, counting back `monthsBack` months. */
function daysAgoOn(monthsBack: number, day: number, now: Date): number {
  const date = new Date(now.getFullYear(), now.getMonth() - monthsBack, day)
  return Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - date.getTime()) / DAY_MS)
}

/** The calendar month (0 is January) that is `monthsBack` months before the one `now` is in. */
function monthOf(monthsBack: number, now: Date): number {
  return (now.getMonth() - monthsBack + 12) % 12
}

export function buildDemoProfiles(): Profile[] {
  const person = (p: { id: string; name: string; email: string | null; color: string; emoji: string | null }, user: string | null, addedBy: string | null, daysAgo: number): Profile => ({
    id: p.id,
    user_id: user,
    name: p.name,
    email: p.email,
    avatar_color: p.color,
    avatar_emoji: p.emoji,
    default_currency: 'CAD',
    created_by: addedBy,
    archived_at: null,
    created_at: at(daysAgo),
  })
  const P = DEMO_PEOPLE
  return [
    // Jane and Surya B have sign-ins. Sarah H is invited but has not signed up yet; Anya Z is only on expenses.
    person(P.me, 'demo-user', null, 400),
    person(P.partner, 'demo-user-2', null, 400),
    person(P.sarah, null, ME, 300),
    person(P.anya, null, ME, 220),
  ]
}

/** Who may sign in: the two who did, and Sarah's invitation waiting to be used. */
export function buildDemoAllowedEmails(): AllowedEmail[] {
  return [DEMO_PEOPLE.me, DEMO_PEOPLE.partner, DEMO_PEOPLE.sarah].map((p) => ({ email: p.email!, name: p.name, avatar_color: p.color, avatar_emoji: p.emoji, default_currency: 'CAD' }))
}

export function buildDemoGroups(): Group[] {
  const group = (id: string, kind: Group['kind'], name: string, description: string, emoji: string, color: string, daysAgo: number): Group => ({
    id,
    name,
    description,
    kind,
    emoji,
    color,
    created_by: ME,
    archived_at: null,
    created_at: at(daysAgo),
  })
  return [
    group(DEMO_HOME, 'home', 'Home expenses', 'Rent, groceries and bills for the apartment', '🏠', '#6366f1', 400),
    group(DEMO_TRIP, 'trip', 'Camping trip', 'Long weekend at the lake with Sarah and Anya', '🏕️', '#0ea5e9', 70),
    group(DEMO_SKI, 'trip', 'Ski weekend', 'Two days on the slopes, all four of us', '⛷️', '#8b5cf6', 220),
    group(DEMO_DINNER, 'other', 'Dinner club', 'One dinner out together every month', '🍜', '#f59e0b', 330),
  ]
}

export function buildDemoMembers(): GroupMember[] {
  const join = (group_id: string, profile_id: string, daysAgo: number): GroupMember => ({ group_id, profile_id, joined_at: at(daysAgo), added_by: ME })
  return [
    ...AT_HOME.map((p) => join(DEMO_HOME, p, 400)),
    ...ON_THE_TRIP.map((p) => join(DEMO_TRIP, p, 70)),
    ...ALL_FOUR.map((p) => join(DEMO_SKI, p, 220)),
    ...ALL_FOUR.map((p) => join(DEMO_DINNER, p, 330)),
  ]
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
  return rows.map(([id, label, kind, color, sort_order]) => ({ id, label, kind, color, sort_order, archived_at: null, created_by: ME, created_at: at(300) }))
}

export function buildDemoBudgets(): Budget[] {
  return [
    { category: 'Groceries', monthly_amount: 500, updated_by: ME, updated_at: at(120) },
    { category: 'Dining out', monthly_amount: 320, updated_by: PARTNER, updated_at: at(90) },
    { category: 'Gas/fuel', monthly_amount: 180, updated_by: ME, updated_at: at(60) },
    { category: 'Clothing', monthly_amount: 200, updated_by: ME, updated_at: at(30) },
  ]
}

export function buildDemoRules(): MerchantRule[] {
  return [
    { id: 'demo-rule-1', key: 'NOFRILLS', match_names: ['NOFRILLS #0453'], description: 'No Frills', category: 'Groceries', group_id: DEMO_HOME, payer_profile_id: ME, ignore: false, use_count: 3, created_by: ME, last_used_at: at(26), created_at: at(90), updated_at: at(26) },
    { id: 'demo-rule-2', key: 'COSTCO', match_names: ['COSTCO WHOLESALE #1234'], description: 'Costco run', category: 'Groceries', group_id: DEMO_HOME, payer_profile_id: null, ignore: false, use_count: 5, created_by: ME, last_used_at: at(2), created_at: at(120), updated_at: at(2) },
    { id: 'demo-rule-3', key: 'PREAUTHORIZEDPAYMENT', match_names: ['PREAUTHORIZED PAYMENT'], description: 'Card payment', category: null, group_id: null, payer_profile_id: null, ignore: true, use_count: 2, created_by: ME, last_used_at: at(15), created_at: at(60), updated_at: at(15) },
  ]
}

interface Variant {
  description: string
  dollars: number
  /** How it was paid, when that goes with the purchase rather than with who paid. */
  method?: string
}

/**
 * Something that happens on the same day(s) of the month: a bill, or a habit like grocery runs.
 * Which variant it is, and who pays, is worked out from the month and the day's place in the
 * list. It looks irregular, so habits are not mistaken for bills, and never changes.
 */
interface Series {
  category: string
  variants: Variant[]
  /** Days of the month it can fall on, in order. */
  days: number[]
  /** Falls on one of those days a month, not on all of them: for things that come up about once a month, at no set time. */
  once?: boolean
  /** Only in these calendar months (0 is January); every month when left out. */
  months?: number[]
  /** How many months go by before it happens again, counting back from this month. */
  every?: number
  /** The variants run in order from the most recent one, so the first in the list is always the latest. */
  inOrder?: boolean
  group: string | null
  /** Who shares it evenly; 'solo' is the payer alone. */
  shared: string[] | 'solo'
  /** Dollars owed by people with a fixed share; the others split what is left. */
  owed?: Record<string, number>
  /** Who pays, taken in turn. */
  payers: string[]
  /** How it was paid. */
  method: string
  /** How each of the payers pays, in the same order as `payers`. */
  methods?: string[]
}

/** One expense or payment of the sample. */
interface Row {
  daysAgo: number
  description: string
  category: string
  dollars: number
  payer: string
  group: string | null
  /** Who shares it evenly; 'solo' is the payer alone. A payment names whoever was paid. */
  shared: string[] | 'solo'
  /** Dollars owed by people with a fixed share; the others in `shared` split what is left. */
  owed?: Record<string, number>
  method: string | null
}

const one = (description: string, dollars: number, method?: string): Variant => ({ description, dollars, method })

const SERIES: Series[] = [
  // The bills of the shared home. Electricity is high this time; the app should notice.
  { category: 'Home rent', variants: [one('Rent', 1000)], days: [1], group: DEMO_HOME, shared: AT_HOME, payers: [PARTNER], method: METHOD_PC },
  { category: 'Car insurance', variants: [one('Car insurance', 168.4)], days: [18], group: DEMO_HOME, shared: AT_HOME, payers: [PARTNER], method: METHOD_SCOTIA },
  { category: 'TV/Phone/Internet', variants: [one('Internet', 79.95)], days: [5], group: DEMO_HOME, shared: AT_HOME, payers: [ME], method: METHOD_ROGERS },
  { category: 'Phone', variants: [one('Phone bill', 55)], days: [7], group: DEMO_HOME, shared: AT_HOME, payers: [PARTNER], method: METHOD_SCOTIA },
  { category: 'Utilities', variants: [one('Electricity bill', 118.6), one('Electricity bill', 74.12), one('Electricity bill', 69.8)], days: [9], every: 2, inOrder: true, group: DEMO_HOME, shared: AT_HOME, payers: [PARTNER], method: METHOD_SCOTIA },
  { category: 'Utilities', variants: [one('Water bill', 92.4)], days: [20], months: [1, 4, 7, 10], group: DEMO_HOME, shared: AT_HOME, payers: [PARTNER], method: METHOD_PC },
  { category: 'Streaming', variants: [one('Streaming', 16.99)], days: [12], group: DEMO_HOME, shared: AT_HOME, payers: [ME], method: METHOD_ROGERS },
  // Subscriptions that are one person's own.
  { category: 'Fitness', variants: [one('Gym membership', 54.99)], days: [3], group: DEMO_HOME, shared: 'solo', payers: [ME], method: METHOD_SCOTIA },
  { category: 'Bus/train', variants: [one('Transit pass', 116)], days: [1], group: DEMO_HOME, shared: 'solo', payers: [ME], method: METHOD_CASH },
  { category: 'Education', variants: [one('Language app', 20.99)], days: [15], group: DEMO_HOME, shared: 'solo', payers: [PARTNER], method: METHOD_ROGERS },

  // Groceries, about once a week, and the other everyday spending of the home.
  {
    category: 'Groceries',
    variants: [
      one('Grocery run', 96.4, METHOD_PC),
      one('Costco run', 142.18, METHOD_COSTCO),
      one('Weekly groceries', 88.47, METHOD_WALMART),
      one('Grocery top-up', 31.65, METHOD_CASH),
      one('Grocery run', 112.38, METHOD_SCOTIA),
      one('Grocery run', 74.9, METHOD_WALMART),
      one('Weekly groceries', 126.53, METHOD_WALMART),
      one('Costco run', 187.26, METHOD_COSTCO),
      one('Grocery top-up', 45.12, METHOD_CASH),
      one('Grocery run', 101.73, METHOD_SCOTIA),
    ],
    days: [2, 9, 16, 23, 28],
    group: DEMO_HOME,
    shared: AT_HOME,
    payers: [ME, PARTNER],
    method: METHOD_PC,
  },
  {
    category: 'Dining out',
    variants: [
      one('Thai takeout', 41.6, METHOD_SCOTIA),
      one('Pizza night', 38.75, METHOD_CASH),
      one('Brunch', 52.4, METHOD_ROGERS),
      one('Sushi dinner', 84.35, METHOD_SCOTIA),
      one('Burger joint', 36.9, METHOD_CASH),
      one('Coffee date', 18.45, METHOD_ROGERS),
      one('Indian takeout', 63.2, METHOD_SCOTIA),
      one('Brunch', 47.8, METHOD_ROGERS),
      one('Pizza night', 42.1, METHOD_CASH),
      one('Taco night', 29.95, METHOD_SCOTIA),
    ],
    days: [6, 14, 26],
    group: DEMO_HOME,
    shared: AT_HOME,
    payers: [ME, PARTNER],
    method: METHOD_SCOTIA,
  },
  {
    category: 'Gas/fuel',
    variants: [one('Gas', 58.7, METHOD_COSTCO), one('Fill-up', 64.3, METHOD_COSTCO), one('Gas', 49.85, METHOD_CASH), one('Gas station', 71.2, METHOD_SCOTIA), one('Fill-up', 55.6, METHOD_COSTCO), one('Gas', 62.15, METHOD_COSTCO)],
    days: [4, 13, 21],
    group: DEMO_HOME,
    shared: AT_HOME,
    payers: [ME, PARTNER],
    method: METHOD_COSTCO,
  },
  {
    category: 'Household supplies',
    variants: [one('Cleaning supplies', 12.89), one('Laundry soap', 22.4), one('Paper towels', 15.75), one('Light bulbs', 18.2)],
    days: [8, 24],
    group: DEMO_HOME,
    shared: AT_HOME,
    payers: [ME, PARTNER],
    method: METHOD_WALMART,
  },
  {
    category: 'Home improvement',
    variants: [one('Hardware store', 63.25), one('Paint and brushes', 47.6), one('Tool set', 89.99), one('Wall shelves', 54.3)],
    days: [11],
    group: DEMO_HOME,
    shared: AT_HOME,
    payers: [ME, PARTNER],
    method: METHOD_WALMART,
  },
  { category: 'Pharmacy', variants: [one('Pharmacy', 18.75, METHOD_SCOTIA), one('Pharmacy', 32.4, METHOD_CASH), one('Pharmacy', 24.1, METHOD_SCOTIA), one('Pharmacy', 41.85, METHOD_SCOTIA)], days: [5, 12, 18, 25], once: true, months: [0, 1, 3, 4, 6, 8, 9, 11], group: DEMO_HOME, shared: AT_HOME, payers: [ME, PARTNER], method: METHOD_SCOTIA },
  { category: 'Entertainment - Other', variants: [one('Movie night', 32.99, METHOD_ROGERS), one('Museum visit', 28, METHOD_CASH), one('Board game café', 42.5, METHOD_SCOTIA), one('Mini golf', 36, METHOD_CASH)], days: [7, 16, 24], once: true, group: DEMO_HOME, shared: AT_HOME, payers: [ME, PARTNER], method: METHOD_SCOTIA },

  // What each of them spends on their own.
  {
    category: 'Clothing',
    variants: [
      one('Winter jacket', 189.5, METHOD_ROGERS),
      one('Running shoes', 129.99, METHOD_WALMART),
      one('Jeans', 68.4, METHOD_WALMART),
      one('Work shirts', 94.2, METHOD_ROGERS),
      one('Raincoat', 112.75, METHOD_ROGERS),
      one('Sneakers', 84.99, METHOD_WALMART),
      one('Gloves and hat', 36.5, METHOD_CASH),
      one('Work clothes', 143.6, METHOD_ROGERS),
    ],
    days: [10, 27],
    group: DEMO_HOME,
    shared: 'solo',
    payers: [ME, PARTNER],
    method: METHOD_WALMART,
  },
  { category: 'Haircut', variants: [one('Haircut', 38)], days: [13], group: DEMO_HOME, shared: 'solo', payers: [ME], method: METHOD_CASH },
  { category: 'Haircut', variants: [one('Haircut', 28)], days: [27], group: DEMO_HOME, shared: 'solo', payers: [PARTNER], method: METHOD_CASH },
  { category: 'Dentist', variants: [one('Dentist', 180)], days: [12], months: [2, 8], group: DEMO_HOME, shared: 'solo', payers: [ME], method: METHOD_SCOTIA },
  { category: 'Doctor', variants: [one('Eye exam', 120)], days: [17], months: [6], group: DEMO_HOME, shared: 'solo', payers: [PARTNER], method: METHOD_SCOTIA },
  { category: 'Health - Other', variants: [one('New glasses', 240)], days: [20], months: [6], group: DEMO_HOME, shared: 'solo', payers: [PARTNER], method: METHOD_ROGERS },

  // The car, books, courses, gifts and the garden: now and then.
  { category: 'Car maintenance', variants: [one('Oil change', 79.95)], days: [23], months: [1, 7], group: DEMO_HOME, shared: AT_HOME, payers: [PARTNER], method: METHOD_SCOTIA },
  { category: 'Car', variants: [one('Car wash', 21.95), one('Car wash', 16.5), one('Car wash', 24.99)], days: [4, 15, 26], once: true, group: DEMO_HOME, shared: 'solo', payers: [ME], method: METHOD_CASH },
  { category: 'Parking', variants: [one('Parking', 14.5)], days: [16], months: [0, 4, 9], group: DEMO_HOME, shared: 'solo', payers: [ME], method: METHOD_CASH },
  { category: 'Books', variants: [one('Books', 24.99), one('Books', 18.5), one('Books', 32.75)], days: [3, 11, 19, 26], once: true, months: [0, 1, 3, 4, 6, 7, 9, 10], group: DEMO_HOME, shared: 'solo', payers: [ME], method: METHOD_SCOTIA },
  { category: 'Education', variants: [one('Online course', 129)], days: [14], months: [4], group: DEMO_HOME, shared: 'solo', payers: [PARTNER], method: METHOD_SCOTIA },
  { category: 'Charity', variants: [one('Charity donation', 100)], days: [10], months: [5, 11], group: DEMO_HOME, shared: 'solo', payers: [ME], method: METHOD_SCOTIA },
  { category: 'Yard', variants: [one('Plant pots', 34.5), one('Garden soil', 28.7)], days: [6], months: [3, 4], group: DEMO_HOME, shared: AT_HOME, payers: [ME], method: METHOD_WALMART },
  { category: 'Furniture', variants: [one('Bookshelf', 129.99), one('Kitchen chairs', 229.5, METHOD_ROGERS), one('Desk lamp', 64.99)], days: [14], months: [1, 5, 9], group: DEMO_HOME, shared: AT_HOME, payers: [PARTNER, ME], method: METHOD_WALMART },
  { category: 'Gifts', variants: [one('Birthday gift', 54.8)], days: [9], months: [1], group: DEMO_HOME, shared: 'solo', payers: [ME], method: METHOD_ROGERS },
  { category: 'Gifts', variants: [one('Wedding gift', 120)], days: [12], months: [5], group: DEMO_HOME, shared: 'solo', payers: [PARTNER], method: METHOD_ROGERS },
  { category: 'Gifts', variants: [one('Holiday gifts', 184.6, METHOD_ROGERS), one('Secret Santa gift', 42.75)], days: [12, 15], months: [11], group: DEMO_HOME, shared: 'solo', payers: [ME, PARTNER], method: METHOD_WALMART },
  // A city break for the two of them, in the summer, outside any group.
  { category: 'Plane', variants: [one('Flight tickets', 642.8)], days: [3], months: [6], group: null, shared: [PARTNER], payers: [ME], method: METHOD_SCOTIA },
  { category: 'Lodging', variants: [one('Hotel', 210)], days: [3], months: [6], group: null, shared: [ME], payers: [PARTNER], method: METHOD_SCOTIA },
  { category: 'Entertainment - Other', variants: [one('Museum pass', 64)], days: [5], months: [6], group: null, shared: [PARTNER], payers: [ME], method: METHOD_CASH },

  // With friends: dinner once a month, games, and a book club with Sarah and Anya. They take turns to pay.
  {
    category: 'Dining out',
    variants: [176.4, 204.8, 158.25, 232.6, 189.9, 215.35, 169.75, 198.2, 241.5, 187.45, 210.9, 226.3].map((dollars) => one('Dinner club', dollars)),
    days: [22],
    group: DEMO_DINNER,
    shared: ALL_FOUR,
    payers: ALL_FOUR,
    method: METHOD_SCOTIA,
    methods: [METHOD_SCOTIA, METHOD_WALMART, METHOD_ROGERS, METHOD_COSTCO],
  },
  {
    category: 'Entertainment - Other',
    variants: [one('Board game night', 44.5), one('Trivia night', 58.2), one('Karaoke', 72.9), one('Movie night out', 65.4)],
    days: [8],
    group: null,
    shared: ALL_FOUR,
    payers: ALL_FOUR,
    method: METHOD_SCOTIA,
    methods: [METHOD_SCOTIA, METHOD_WALMART, METHOD_ROGERS, METHOD_COSTCO],
  },
  {
    category: 'Books',
    variants: [one('Book club picks', 48.6), one('Novels for book club', 62.25), one('Book club order', 39.9)],
    days: [10],
    group: null,
    shared: [SARAH, ANYA],
    payers: [ME, SARAH, ANYA],
    method: METHOD_SCOTIA,
    methods: [METHOD_SCOTIA, METHOD_ROGERS, METHOD_COSTCO],
  },
]

/** The trips, which happen once each: `monthsBack` months ago on day `day`. */
const TRIPS: [monthsBack: number, day: number, description: string, category: string, dollars: number, payer: string, group: string, shared: string[], method: string][] = [
  // The camping trip, two months ago.
  [2, 6, 'Campsite fees', 'Lodging', 128, ME, DEMO_TRIP, ON_THE_TRIP, METHOD_SCOTIA],
  [2, 6, 'Firewood', 'Household supplies', 22, SARAH, DEMO_TRIP, ON_THE_TRIP, METHOD_CASH],
  [2, 7, 'Trip groceries', 'Groceries', 84.35, ANYA, DEMO_TRIP, ON_THE_TRIP, METHOD_WALMART],
  [2, 7, 'Canoe rental', 'Outdoor activities', 140, SARAH, DEMO_TRIP, ON_THE_TRIP, METHOD_ROGERS],
  [2, 8, 'Gas', 'Gas/fuel', 58.7, ME, DEMO_TRIP, ON_THE_TRIP, METHOD_COSTCO],
  // The ski weekend, seven months ago.
  [7, 13, 'Lift tickets', 'Sports', 320, ME, DEMO_SKI, ALL_FOUR, METHOD_SCOTIA],
  [7, 13, 'Lodge', 'Lodging', 240, PARTNER, DEMO_SKI, ALL_FOUR, METHOD_SCOTIA],
  [7, 14, 'Gas', 'Gas/fuel', 85, SARAH, DEMO_SKI, ALL_FOUR, METHOD_COSTCO],
  [7, 14, 'Dinner', 'Dining out', 150, ANYA, DEMO_SKI, ALL_FOUR, METHOD_ROGERS],
  [7, 15, 'Gear rental', 'Sports', 96, ME, DEMO_SKI, ALL_FOUR, METHOD_CASH],
]

/** The odd ones out: `monthsBack` months ago on day `day`. */
const ONCE: [monthsBack: number, day: number, description: string, category: string, dollars: number, payer: string, shared: string[], method: string, owed?: Record<string, number>][] = [
  // A concert with Anya this month, and a birthday dinner for Sarah last month, on her birthday: she owes nothing.
  [0, 5, 'Concert tickets', 'Music', 90, ME, [ANYA], METHOD_ROGERS],
  [1, 20, 'Birthday dinner', 'Dining out', 72, ME, [SARAH, ANYA], METHOD_SCOTIA, { [SARAH]: 0 }],
]

function seriesRows(series: Series, index: number, now: Date, spread: number): Row[] {
  const rows: Row[] = []
  const happens = (monthsBack: number) => (series.every ? monthsBack % series.every === 0 : series.months ? series.months.includes(monthOf(monthsBack, now)) : true)
  const pick = (salt: number, monthsBack: number, occurrence: number) => stable(spread, index, salt, monthsBack, occurrence)
  // Months that have a row, counted from the most recent: with the variants in order, the first
  // variant is then the latest however early in the month it is.
  let counted = 0
  for (let monthsBack = 0; monthsBack < MONTHS_OF_HISTORY; monthsBack++) {
    if (!happens(monthsBack)) continue
    // A thing that comes up once a month falls on one of its days; the others happen on all of theirs.
    const places = series.once ? [pick(1, monthsBack, 0) % series.days.length] : series.days.map((_, i) => i)
    let hasRow = false
    places.forEach((place) => {
      const daysAgo = daysAgoOn(monthsBack, series.days[place]!, now)
      if (daysAgo < 0) return
      hasRow = true
      const variant = series.variants[series.inOrder ? (counted + place) % series.variants.length : pick(2, monthsBack, place) % series.variants.length]!
      const payerIndex = (monthsBack * (series.payers.length + 1) + place) % series.payers.length
      rows.push({
        daysAgo,
        description: variant.description,
        category: series.category,
        dollars: variant.dollars,
        payer: series.payers[payerIndex]!,
        group: series.group,
        shared: series.shared,
        owed: series.owed,
        method: variant.method ?? series.methods?.[payerIndex] ?? series.method,
      })
    })
    if (hasRow) counted++
  }
  return rows
}

/** How one expense is split: who paid and who owes what, in cents. */
function splitOf(row: Row): { profile_id: string; paid: number; owed: number }[] {
  const total = toCents(row.dollars)
  const participants = row.shared === 'solo' ? [row.payer] : row.shared.includes(row.payer) ? row.shared : [row.payer, ...row.shared]
  const fixed = Object.entries(row.owed ?? {}).map(([pid, d]) => [pid, toCents(d)] as const)
  const rest = Math.max(0, total - fixed.reduce((s, [, c]) => s + c, 0))
  const others = participants.filter((p) => !fixed.some(([pid]) => pid === p))
  const each = others.length ? Math.floor(rest / others.length) : 0
  return participants.map((pid) => {
    const set = fixed.find(([f]) => f === pid)?.[1]
    // The odd cent, if there is one, goes on the last of those splitting the rest.
    const owed = set !== undefined ? set : pid === others[others.length - 1] ? rest - each * (others.length - 1) : each
    return { profile_id: pid, paid: pid === row.payer ? total : 0, owed }
  })
}

const nameOf = (id: string) => Object.values(DEMO_PEOPLE).find((p) => p.id === id)!.name

/** A payment from one of them to another, worded as the app words one made from Settle up. */
const payment = (from: string, to: string, cents: number, daysAgo: number, group: string | null): Row => ({ daysAgo, description: `${nameOf(from)} paid ${nameOf(to)}`, category: PAYMENT_CATEGORY, dollars: fromCents(cents), payer: from, group, shared: [to], method: null })

/**
 * Payments that leave everyone square in a group after a month, which is how the app keeps score
 * there — by what each person is owed overall: whoever owes pays whoever paid for them.
 */
function settling(rows: Row[], daysAgo: number, group: string): Row[] {
  const net = new Map<string, number>()
  for (const row of rows) for (const s of splitOf(row)) net.set(s.profile_id, (net.get(s.profile_id) ?? 0) + s.paid - s.owed)
  const owing = [...net].filter(([, n]) => n < 0).sort((a, b) => a[1] - b[1])
  const owed = [...net].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1])
  const out: Row[] = []
  while (owing.length && owed.length) {
    const [from] = owing[0]!
    const [to] = owed[0]!
    const cents = Math.min(-owing[0]![1], owed[0]![1])
    out.push(payment(from, to, cents, daysAgo, group))
    owing[0] = [from, owing[0]![1] + cents]
    owed[0] = [to, owed[0]![1] - cents]
    if (owing[0]![1] === 0) owing.shift()
    if (owed[0]![1] === 0) owed.shift()
  }
  return out
}

/**
 * The same between friends outside groups, where the app keeps score one pair at a time: in each
 * pair, whoever has paid less towards what they both share pays the other the difference.
 */
function settlingBetween(rows: Row[], daysAgo: number): Row[] {
  const owed = new Map<string, number>()
  for (const row of rows) for (const s of splitOf(row)) if (s.profile_id !== row.payer && s.owed > 0) owed.set(`${s.profile_id}|${row.payer}`, (owed.get(`${s.profile_id}|${row.payer}`) ?? 0) + s.owed)
  const out: Row[] = []
  const seen = new Set<string>()
  for (const key of owed.keys()) {
    if (seen.has(key)) continue
    const [a, b] = key.split('|') as [string, string]
    const back = `${b}|${a}`
    seen.add(key)
    seen.add(back)
    const difference = (owed.get(key) ?? 0) - (owed.get(back) ?? 0)
    if (difference > 0) out.push(payment(a, b, difference, daysAgo, null))
    else if (difference < 0) out.push(payment(b, a, -difference, daysAgo, null))
  }
  return out
}

/**
 * A year of expenses for the four of them, ending today. They settle up at the end of every month
 * that has gone by, in each group and between friends, so the Accounts page shows what this month
 * has left open.
 */
export function buildDemoExpenses(now: Date = new Date(), spread: number = SPREAD): { expenses: Expense[]; shares: ExpenseShare[] } {
  const today = toISODate(now)
  const rows: Row[] = [...SERIES.flatMap((series, index) => seriesRows(series, index, now, spread))]
  for (const [monthsBack, day, description, category, dollars, payer, group, shared, method] of TRIPS) {
    const daysAgo = daysAgoOn(monthsBack, day, now)
    if (daysAgo >= 0) rows.push({ daysAgo, description, category, dollars, payer, group, shared, method })
  }
  for (const [monthsBack, day, description, category, dollars, payer, shared, method, owed] of ONCE) {
    const daysAgo = daysAgoOn(monthsBack, day, now)
    if (daysAgo >= 0) rows.push({ daysAgo, description, category, dollars, payer, group: null, shared, owed, method })
  }
  // Months are settled one group at a time, and then all that is shared outside groups together.
  const scopes = new Map<string, Row[]>()
  for (const row of rows) {
    const key = `${monthKey(addDays(today, -row.daysAgo))}|${row.group ?? ''}`
    scopes.set(key, [...(scopes.get(key) ?? []), row])
  }
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  for (const [key, scopeRows] of scopes) {
    const month = key.slice(0, 7)
    const group = key.slice(8)
    // Not the month that is still going on.
    if (month === monthKey(today)) continue
    const lastDay = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)
    const daysAgo = Math.round((startOfToday - lastDay.getTime()) / DAY_MS)
    rows.push(...(group ? settling(scopeRows, daysAgo, group) : settlingBetween(scopeRows, daysAgo)))
  }

  const expenses: Expense[] = []
  const shares: ExpenseShare[] = []
  for (const row of rows) {
    const id = newId()
    const createdAt = at(row.daysAgo)
    const isPayment = row.category === PAYMENT_CATEGORY
    expenses.push({
      id,
      group_id: row.group,
      description: row.description,
      notes: null,
      amount: row.dollars,
      currency: 'CAD',
      category: row.category,
      expense_date: addDays(today, -row.daysAgo),
      payer_profile_id: row.payer,
      is_payment: isPayment,
      split_method: row.owed || isPayment ? 'exact' : 'equal',
      source: 'manual',
      import_batch_id: null,
      payment_method_id: row.method,
      receipt_path: null,
      created_by: row.payer,
      created_at: createdAt,
      updated_at: createdAt,
      deleted_at: null,
    })
    if (isPayment) {
      // Whoever was paid is on it only as the one who received it; they owe nothing.
      shares.push({ expense_id: id, profile_id: row.payer, paid: row.dollars, owed: 0 })
      shares.push({ expense_id: id, profile_id: row.shared[0]!, paid: 0, owed: row.dollars })
      continue
    }
    for (const s of splitOf(row)) shares.push({ expense_id: id, profile_id: s.profile_id, paid: fromCents(s.paid), owed: fromCents(s.owed) })
  }
  return { expenses, shares }
}
