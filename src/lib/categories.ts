import type { Expense } from './types'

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

export type CategorySection = 'essentials' | 'home' | 'going out' | 'transport' | 'bills' | 'life'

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

export const CATEGORIES: CategoryDef[] = DEFS.map(([id, icon, color, section]) => ({ id, label: id, icon, color, section }))
export const DEFAULT_CATEGORY = 'General'
/** Payments are not an expense category you pick; settle-ups are filed under it. */
export const PAYMENT_CATEGORY = 'Payment'

const BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]))
BY_ID.set(PAYMENT_CATEGORY, { id: PAYMENT_CATEGORY, label: 'Payment', icon: 'HandCoins', color: '#0ea5e9', section: 'essentials' })

/** The categories offered in the picker (everything except the internal "Payment"). */
export const PICKABLE_CATEGORIES: CategoryDef[] = CATEGORIES

export const CATEGORY_SECTIONS: { id: CategorySection; title: string }[] = [
  { id: 'essentials', title: 'Common' },
  { id: 'home', title: 'Home' },
  { id: 'going out', title: 'Going out' },
  { id: 'transport', title: 'Transport' },
  { id: 'bills', title: 'Bills' },
  { id: 'life', title: 'Life' },
]

export function isCategory(id: string | null | undefined): id is string {
  return !!id && BY_ID.has(id)
}

export function categoryDef(id: string | null | undefined): CategoryDef {
  return (id && BY_ID.get(id)) || BY_ID.get(DEFAULT_CATEGORY)!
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
 * Maps a category coming from a CSV export onto our list. Unknown names fall back to
 * General rather than being dropped silently; the caller can surface that as a warning.
 */
export function normalizeCategory(raw: string | null | undefined): { category: string; matched: boolean } {
  const clean = (raw ?? '').trim()
  if (!clean) return { category: DEFAULT_CATEGORY, matched: false }
  if (BY_ID.has(clean)) return { category: clean, matched: true }
  if (clean.toLowerCase() === PAYMENT_CATEGORY.toLowerCase()) return { category: PAYMENT_CATEGORY, matched: true }
  const alias = ALIASES[clean]
  if (alias) return { category: alias, matched: true }
  const loose = CATEGORIES.find((c) => c.id.toLowerCase() === clean.toLowerCase())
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
    .map(([id]) => BY_ID.get(id)!)
}
