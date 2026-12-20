import { beforeEach, describe, expect, it } from 'vitest'
import type { Category, Expense } from '../src/lib/types'
import {
  ALWAYS_THERE,
  builtInName,
  CATEGORIES,
  CATEGORY_COLORS,
  CATEGORY_ICONS,
  CATEGORY_NAME_MAX,
  CATEGORY_SECTIONS,
  categoryDef,
  categoryNameProblem,
  DEFAULT_CATEGORY,
  frequentCategories,
  isCategory,
  isKnownCategory,
  normalizeCategory,
  PAYMENT_CATEGORY,
  pickableCategories,
  setHouseholdCategories,
} from '../src/lib/categories'
import { applyBatch } from '../src/lib/store/applyBatch'
import { EMPTY_SNAPSHOT } from '../src/lib/store/types'

const at = '2026-12-18T12:00:00.000Z'
/** A row as the household's list stores it. */
const stored = (name: string, patch: Partial<Category> = {}): Category => ({ name, color: null, icon: null, archived_at: null, created_by: null, created_at: at, ...patch })
const coffee = (patch: Partial<Category> = {}) => stored('Coffee', { color: '#ea580c', icon: 'Utensils', ...patch })
const ids = () => pickableCategories().map((c) => c.id)
let seq = 0
const expense = (category: string, isPayment = false): Expense => ({
  id: `e${(seq += 1)}`,
  group_id: 'home',
  description: 'Something',
  notes: null,
  amount: 10,
  currency: 'CAD',
  category,
  expense_date: '2026-12-01',
  payer_profile_id: 'me',
  is_payment: isPayment,
  split_method: 'equal',
  source: 'manual',
  import_batch_id: null,
  payment_method_id: null,
  receipt_path: null,
  created_by: 'me',
  created_at: at,
  updated_at: at,
  deleted_at: null,
})

beforeEach(() => setHouseholdCategories([]))

describe('the category list', () => {
  it('starts as the app’s own, in the app’s order, with General first', () => {
    expect(ids()).toEqual(CATEGORIES.map((c) => c.id))
    expect(ids()[0]).toBe(DEFAULT_CATEGORY)
    expect(isCategory('Groceries')).toBe(true)
    expect(isCategory('Coffee')).toBe(false)
    expect(isCategory(null)).toBe(false)
    // General is where anything unrecognised lands, so it stays even if a copy says it was removed.
    expect(ALWAYS_THERE).toBe(DEFAULT_CATEGORY)
    setHouseholdCategories([stored(' general ', { archived_at: at })])
    expect(ids()[0]).toBe(DEFAULT_CATEGORY)
    // Every icon the app uses can be chosen for a category of the household's own, and every
    // category sits in a group the picker shows.
    for (const c of CATEGORIES) {
      expect(CATEGORY_ICONS, c.id).toContain(c.icon)
      expect(CATEGORY_SECTIONS.map((s) => s.id)).toContain(c.section)
    }
    expect(CATEGORY_SECTIONS.map((s) => s.title)).toEqual(['Common', 'Yours', 'Home', 'Going out', 'Transport', 'Bills', 'Life'])
  })

  it('takes in a category the household adds, after the app’s own and by name', () => {
    setHouseholdCategories([coffee(), stored('Baby gear', { color: '#ec4899', icon: 'Baby' })])
    expect(ids().slice(-2)).toEqual(['Baby gear', 'Coffee'])
    expect(categoryDef('Coffee')).toEqual({ id: 'Coffee', label: 'Coffee', icon: 'Utensils', color: '#ea580c', section: 'mine' })
    expect(isCategory('Coffee')).toBe(true)
    expect(isKnownCategory('Coffee')).toBe(true)
    // A name is matched exactly; anything else is not a category.
    expect(isCategory('coffee')).toBe(false)
    // A look that was never chosen falls back to the plain one.
    setHouseholdCategories([stored('Tea', { color: 'red', icon: 'Nope' })])
    expect(categoryDef('Tea')).toMatchObject({ icon: 'Tag', color: CATEGORY_COLORS[0] })
  })

  it('leaves out a category that was removed, while expenses filed under it keep their look', () => {
    setHouseholdCategories([stored('Yard', { archived_at: at }), coffee({ archived_at: at })])
    expect(ids()).toHaveLength(CATEGORIES.length - 1)
    expect(ids()).not.toContain('Yard')
    expect(ids()).not.toContain('Coffee')
    expect(isCategory('Yard')).toBe(false)
    expect(isKnownCategory('Yard')).toBe(true)
    expect(categoryDef('Yard')).toMatchObject({ icon: 'Leaf', color: '#65a30d' })
    expect(categoryDef('Coffee')).toMatchObject({ icon: 'Utensils', color: '#ea580c' })
    // Brought back: offered again, as if nothing happened.
    setHouseholdCategories([stored('Yard'), coffee()])
    expect(ids()).toEqual([...CATEGORIES.map((c) => c.id), 'Coffee'])
  })

  it('tells the app’s own names whatever the case, and nothing else', () => {
    expect(builtInName(' GROCERIES ')).toBe('Groceries')
    expect(builtInName(PAYMENT_CATEGORY)).toBe(PAYMENT_CATEGORY)
    expect(builtInName('Coffee')).toBeNull()
    expect(builtInName('')).toBeNull()
  })

  it('says why a name cannot be used for a category', () => {
    expect(categoryNameProblem('')).toBe('Give the category a name.')
    expect(categoryNameProblem('x'.repeat(CATEGORY_NAME_MAX + 1))).toBe(`Keep the name to ${CATEGORY_NAME_MAX} characters or fewer.`)
    expect(categoryNameProblem(' groceries ')).toBe('There is already a category called “Groceries”.')
    expect(categoryNameProblem('payment')).toBe('That name is kept for payments.')
    setHouseholdCategories([coffee()])
    expect(categoryNameProblem(' COFFEE ')).toBe('There is already a category called “Coffee”.')
    // Except for the category being edited, compared tidily; and a name in no list is free.
    expect(categoryNameProblem('coffee', 'Coffee')).toBeNull()
    expect(categoryNameProblem(' Tea ')).toBeNull()
  })

  it('matches names coming from a file onto the list, the household’s own included', () => {
    setHouseholdCategories([coffee(), stored('Yard', { archived_at: at })])
    expect(normalizeCategory(' coffee ')).toEqual({ category: 'Coffee', matched: true })
    expect(normalizeCategory('GROCERIES')).toEqual({ category: 'Groceries', matched: true })
    expect(normalizeCategory('Rent')).toEqual({ category: 'Home rent', matched: true })
    expect(normalizeCategory(PAYMENT_CATEGORY)).toEqual({ category: PAYMENT_CATEGORY, matched: true })
    // A category the household removed counts as unknown, like any name it has never used.
    expect(normalizeCategory('Yard')).toEqual({ category: DEFAULT_CATEGORY, matched: false })
    expect(normalizeCategory('Sports gear')).toEqual({ category: DEFAULT_CATEGORY, matched: false })
    expect(normalizeCategory('')).toEqual({ category: DEFAULT_CATEGORY, matched: false })
    expect(normalizeCategory(null)).toEqual({ category: DEFAULT_CATEGORY, matched: false })
  })

  it('finds the ones used most, leaving out payments and removed ones', () => {
    setHouseholdCategories([coffee(), stored('Yard', { archived_at: at })])
    const history = [expense('Groceries'), expense('Groceries'), expense('Coffee'), expense('Coffee'), expense('Coffee'), expense('Yard'), expense(PAYMENT_CATEGORY, true)]
    expect(frequentCategories(history).map((c) => [c.id, c.section])).toEqual([
      ['Coffee', 'mine'],
      ['Groceries', 'essentials'],
    ])
  })
})

describe('saving changes to the list', () => {
  it('adds, changes and removes a category by its name, and nothing else moves', () => {
    let data = applyBatch(EMPTY_SNAPSHOT, { categories: [coffee()] })
    expect(data.categories).toEqual([coffee()])
    // The same name again changes that row instead of adding a second one.
    data = applyBatch(data, { categories: [stored('Yard'), coffee({ archived_at: at })] })
    expect(data.categories.map((c) => [c.name, c.archived_at])).toEqual([
      ['Coffee', at],
      ['Yard', null],
    ])
    expect({ ...data, categories: [] }).toEqual({ ...EMPTY_SNAPSHOT, categories: [] })
  })
})
