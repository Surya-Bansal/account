import type { Category, Expense } from './types'

export type CategoryIconName =
  | 'Tag'
  | 'Utensils'
  | 'ShoppingCart'
  | 'Home'
  | 'Zap'
  | 'Armchair'
  | 'Car'
  | 'Landmark'
  | 'Flame'
  | 'WashingMachine'
  | 'Hammer'
  | 'Wrench'
  | 'Baby'
  | 'Dog'
  | 'Cat'
  | 'Leaf'
  | 'Pizza'
  | 'Clapperboard'
  | 'Music'
  | 'Trophy'
  | 'Drama'
  | 'Tent'
  | 'Dices'
  | 'Plane'
  | 'Ship'
  | 'Fuel'
  | 'ShieldCheck'
  | 'CircleParking'
  | 'Milestone'
  | 'FileText'
  | 'Bus'
  | 'Bike'
  | 'Tv'
  | 'Smartphone'
  | 'Wifi'
  | 'Shirt'
  | 'Gift'
  | 'GraduationCap'
  | 'BookOpen'
  | 'HeartPulse'
  | 'Stethoscope'
  | 'Pill'
  | 'Dumbbell'
  | 'Scissors'
  | 'HeartHandshake'
  | 'Church'
  | 'Briefcase'
  | 'Sparkles'
  | 'HandCoins'
  | 'BedDouble'

/** 'mine' holds the categories the household added itself. */
export type CategorySection = 'essentials' | 'home' | 'going out' | 'transport' | 'bills' | 'life' | 'mine'

export interface CategoryDef {
  id: string
  label: string
  icon: CategoryIconName
  color: string
  section: CategorySection
}

const DEFS: [string, CategoryIconName, string, CategorySection][] = [
  // The everyday ones — shown first in the picker.
  ['General', 'Tag', '#64748b', 'essentials'],
  ['Dining out', 'Utensils', '#f59e0b', 'essentials'],
  ['Groceries', 'ShoppingCart', '#10b981', 'essentials'],
  ['Home rent', 'Home', '#6366f1', 'essentials'],
  ['Utilities', 'Zap', '#0ea5e9', 'essentials'],
  ['Furniture', 'Armchair', '#8b5cf6', 'essentials'],
  ['Car', 'Car', '#ef4444', 'essentials'],
  // Home
  ['Mortgage', 'Landmark', '#4f46e5', 'home'],
  ['Heat/gas', 'Flame', '#f97316', 'home'],
  ['Household supplies', 'WashingMachine', '#14b8a6', 'home'],
  ['Home improvement', 'Hammer', '#a16207', 'home'],
  ['Home services', 'Wrench', '#7c3aed', 'home'],
  ['Baby', 'Baby', '#ec4899', 'home'],
  ['Pet food', 'Dog', '#b45309', 'home'],
  ['Pet supplies', 'Cat', '#92400e', 'home'],
  ['Yard', 'Leaf', '#65a30d', 'home'],
  // Going out
  ['Food and drink - Other', 'Pizza', '#ea580c', 'going out'],
  ['Movies', 'Clapperboard', '#7c3aed', 'going out'],
  ['Music', 'Music', '#2563eb', 'going out'],
  ['Sports', 'Trophy', '#dc2626', 'going out'],
  ['Theater', 'Drama', '#9333ea', 'going out'],
  ['Outdoor activities', 'Tent', '#16a34a', 'going out'],
  ['Entertainment - Other', 'Dices', '#0891b2', 'going out'],
  // Transport
  ['Gas/fuel', 'Fuel', '#e11d48', 'transport'],
  ['Car maintenance', 'Wrench', '#475569', 'transport'],
  ['Car insurance', 'ShieldCheck', '#334155', 'transport'],
  ['Parking', 'CircleParking', '#525252', 'transport'],
  ['Tolls', 'Milestone', '#525252', 'transport'],
  ['Taxi', 'Car', '#f97316', 'transport'],
  ['Bus/train', 'Bus', '#0284c7', 'transport'],
  ['Plane', 'Plane', '#2563eb', 'transport'],
  ['Lodging', 'BedDouble', '#7c3aed', 'transport'],
  ['Boat', 'Ship', '#0e7490', 'transport'],
  ['Bicycle', 'Bike', '#15803d', 'transport'],
  // Bills
  ['TV/Phone/Internet', 'Wifi', '#0284c7', 'bills'],
  ['Streaming', 'Tv', '#dc2626', 'bills'],
  ['Phone', 'Smartphone', '#4f46e5', 'bills'],
  // Life
  ['Life - Other', 'Briefcase', '#64748b', 'life'],
  ['Clothing', 'Shirt', '#db2777', 'life'],
  ['Gifts', 'Gift', '#e11d48', 'life'],
  ['Education', 'GraduationCap', '#1d4ed8', 'life'],
  ['Books', 'BookOpen', '#92400e', 'life'],
  ['Health - Other', 'HeartPulse', '#dc2626', 'life'],
  ['Doctor', 'Stethoscope', '#be123c', 'life'],
  ['Dentist', 'Sparkles', '#0891b2', 'life'],
  ['Pharmacy', 'Pill', '#059669', 'life'],
  ['Health insurance', 'ShieldCheck', '#334155', 'life'],
  ['Fitness', 'Dumbbell', '#ea580c', 'life'],
  ['Haircut', 'Scissors', '#71717a', 'life'],
  ['Charity', 'HeartHandshake', '#16a34a', 'life'],
  ['Church', 'Church', '#a16207', 'life'],
]

/** The categories that come with the app, in the order they are offered. */
export const CATEGORIES: CategoryDef[] = DEFS.map(([id, icon, color, section]) => ({ id, label: id, icon, color, section }))
export const DEFAULT_CATEGORY = 'General'
/** Payments are not an expense category you pick; settle-ups are filed under it. */
export const PAYMENT_CATEGORY = 'Payment'
/** The one category an expense falls back on, so it can never be removed. */
export const ALWAYS_THERE = DEFAULT_CATEGORY
/** The longest a category's name may be. */
export const CATEGORY_NAME_MAX = 40

/** Icons a household can give a category of its own: the ones the built-in ones use. */
export const CATEGORY_ICONS: CategoryIconName[] = [...new Set<CategoryIconName>([...DEFS.map(([, icon]) => icon), 'HandCoins'])]
/** What each of those shows, in plain words: for tooltips and screen readers. */
export const CATEGORY_ICON_LABELS: Record<CategoryIconName, string> = {
  Tag: 'Tag',
  Utensils: 'Fork and knife',
  ShoppingCart: 'Shopping cart',
  Home: 'House',
  Zap: 'Lightning bolt',
  Armchair: 'Armchair',
  Car: 'Car',
  Landmark: 'Bank',
  Flame: 'Flame',
  WashingMachine: 'Washing machine',
  Hammer: 'Hammer',
  Wrench: 'Wrench',
  Baby: 'Baby',
  Dog: 'Dog',
  Cat: 'Cat',
  Leaf: 'Leaf',
  Pizza: 'Pizza',
  Clapperboard: 'Film clapper',
  Music: 'Music note',
  Trophy: 'Trophy',
  Drama: 'Theatre masks',
  Tent: 'Tent',
  Dices: 'Dice',
  Plane: 'Plane',
  Ship: 'Ship',
  Fuel: 'Fuel pump',
  ShieldCheck: 'Shield with a check mark',
  CircleParking: 'Parking sign',
  Milestone: 'Signpost',
  FileText: 'Document',
  Bus: 'Bus',
  Bike: 'Bicycle',
  Tv: 'Television',
  Smartphone: 'Mobile phone',
  Wifi: 'Wi-Fi',
  Shirt: 'Shirt',
  Gift: 'Gift',
  GraduationCap: 'Graduation cap',
  BookOpen: 'Open book',
  HeartPulse: 'Heartbeat',
  Stethoscope: 'Stethoscope',
  Pill: 'Pill',
  Dumbbell: 'Dumbbell',
  Scissors: 'Scissors',
  HeartHandshake: 'Helping hands',
  Church: 'Church',
  Briefcase: 'Briefcase',
  Sparkles: 'Sparkles',
  HandCoins: 'Hand with coins',
  BedDouble: 'Bed',
}
/** Colours offered for a category of the household's own. */
export const CATEGORY_COLORS: string[] = [
  '#64748b', '#f59e0b', '#10b981', '#6366f1', '#0ea5e9', '#8b5cf6', '#ef4444', '#f97316', '#14b8a6', '#ec4899',
  '#e11d48', '#2563eb', '#0891b2', '#7c3aed', '#db2777', '#65a30d',
]

const PAYMENT_DEF: CategoryDef = { id: PAYMENT_CATEGORY, label: 'Payment', icon: 'HandCoins', color: '#0ea5e9', section: 'essentials' }

const BUILT_IN = new Map<string, CategoryDef>([...CATEGORIES, PAYMENT_DEF].map((c) => [c.id, c]))
const BUILT_IN_BY_LOWER = new Map([...BUILT_IN.values()].map((c) => [c.id.toLowerCase(), c.id]))

/** Categories the household added itself, by name — including any it has removed since. */
const own = new Map<string, CategoryDef>()
/** Names of categories, the app's or the household's, that the household has removed. */
let removed = new Set<string>()

/** The built-in category a name refers to, whatever its case; null for any other name. */
export function builtInName(name: string): string | null {
  return BUILT_IN_BY_LOWER.get(name.trim().toLowerCase()) ?? null
}

/**
 * Brings the list in step with what is stored for the household: the categories it added, and
 * the names it removed. The store calls this whenever its data changes, so every lookup below
 * (in every screen) answers for the household without each having to pass the list around.
 */
export function setHouseholdCategories(rows: Category[] | undefined): void {
  own.clear()
  removed = new Set()
  for (const row of rows ?? []) {
    const name = row.name.trim()
    if (!name) continue
    const builtIn = builtInName(name)
    if (!builtIn) {
      const icon = CATEGORY_ICONS.find((i) => i === row.icon) ?? 'Tag'
      const color = row.color && /^#[0-9a-f]{6}$/i.test(row.color) ? row.color : CATEGORY_COLORS[0]!
      own.set(name, { id: name, label: name, icon, color, section: 'mine' })
    }
    // The one every expense can fall back on is never removed, whatever a copy from elsewhere says.
    if (row.archived_at && (builtIn ?? name) !== ALWAYS_THERE) removed.add(builtIn ?? name)
  }
}

const lookup = (id: string): CategoryDef | undefined => BUILT_IN.get(id) ?? own.get(id)

/** Any category an expense may be filed under, including one that has been removed since. */
export function isKnownCategory(id: string): boolean
export function isKnownCategory(id: string | null | undefined): id is string
export function isKnownCategory(id: string | null | undefined): boolean {
  return !!id && lookup(id) !== undefined
}

/** A category that can be chosen now: known, and not removed. */
export function isCategory(id: string): boolean
export function isCategory(id: string | null | undefined): id is string
export function isCategory(id: string | null | undefined): boolean {
  return isKnownCategory(id) && !removed.has(id)
}

/** The icon and colour of a category. Anything unknown reads as General. */
export function categoryDef(id: string | null | undefined): CategoryDef {
  return (id && lookup(id)) || BUILT_IN.get(DEFAULT_CATEGORY)!
}

/** The categories offered in the picker: the app's own in their order, then the household's by name. Removed ones are left out. */
export function pickableCategories(): CategoryDef[] {
  return [...CATEGORIES.filter((c) => !removed.has(c.id)), ...[...own.values()].filter((c) => !removed.has(c.id)).sort((a, b) => a.label.localeCompare(b.label))]
}

export const CATEGORY_SECTIONS: { id: CategorySection; title: string }[] = [
  { id: 'essentials', title: 'Common' },
  { id: 'mine', title: 'Yours' },
  { id: 'home', title: 'Home' },
  { id: 'going out', title: 'Going out' },
  { id: 'transport', title: 'Transport' },
  { id: 'bills', title: 'Bills' },
  { id: 'life', title: 'Life' },
]

/** Why a new category cannot be called this, or null when it can. `keep` is the one being edited. */
export function categoryNameProblem(name: string, keep?: string | null): string | null {
  const clean = name.trim()
  if (!clean) return 'Give the category a name.'
  if (clean.length > CATEGORY_NAME_MAX) return `Keep the name to ${CATEGORY_NAME_MAX} characters or fewer.`
  if (clean.toLowerCase() === PAYMENT_CATEGORY.toLowerCase()) return 'That name is kept for payments.'
  const taken = pickableCategories().find((c) => c.id.toLowerCase() === clean.toLowerCase())
  return taken && taken.id !== keep ? `There is already a category called “${taken.id}”.` : null
}

/** Category names that other apps use, which we call something else. */
const ALIASES: Record<string, string> = {
  Rent: 'Home rent',
  Utility: 'Utilities',
  Internet: 'TV/Phone/Internet',
  Phone: 'TV/Phone/Internet',
  'Gas/fuel': 'Gas/fuel',
}

/**
 * Maps a category coming from a CSV export onto our list — the household's own included.
 * Unknown names fall back to General rather than being dropped silently; the caller can surface
 * that as a warning. A category the household has removed counts as unknown.
 */
export function normalizeCategory(raw: string | null | undefined): { category: string; matched: boolean } {
  const clean = (raw ?? '').trim()
  if (!clean) return { category: DEFAULT_CATEGORY, matched: false }
  if (clean.toLowerCase() === PAYMENT_CATEGORY.toLowerCase()) return { category: PAYMENT_CATEGORY, matched: true }
  if (isCategory(clean)) return { category: clean, matched: true }
  const alias = ALIASES[clean]
  if (alias && isCategory(alias)) return { category: alias, matched: true }
  const loose = pickableCategories().find((c) => c.id.toLowerCase() === clean.toLowerCase())
  if (loose) return { category: loose.id, matched: true }
  return { category: DEFAULT_CATEGORY, matched: false }
}

/** The categories this household actually uses, most used first — powers "Frequent" in the picker. */
export function frequentCategories(expenses: Expense[], limit = 8): CategoryDef[] {
  const counts = new Map<string, number>()
  for (const e of expenses) {
    if (e.is_payment || !isCategory(e.category)) continue
    counts.set(e.category, (counts.get(e.category) ?? 0) + 1)
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([id]) => categoryDef(id))
}
