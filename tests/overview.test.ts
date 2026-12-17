import { describe, expect, it } from 'vitest'
import type { Budget, Expense, ExpenseShare, PaymentMethod } from '../src/lib/types'
import { byCategory, byPaymentMethod, compareCategories, compareMonths, inMonth, NO_METHOD, recentMonths, scopeExpenses, shiftMonth, summarizeMonth, yearInReview } from '../src/lib/overview'
import { budgetStatuses, unbudgetedCategories } from '../src/lib/budgets'
import { billKey, detectRecurring } from '../src/lib/recurring'
import { lastEntryFor, suggestEntries } from '../src/lib/suggest'
import { activeFilterCount, DEFAULT_FILTERS, parseQuery, searchExpenses } from '../src/lib/search'
import { CATEGORIES } from '../src/lib/categories'
import { categorySheet, expenseSheet, methodSheet } from '../src/lib/export'

let seq = 0
function expense(date: string, description: string, amount: number, extra: Partial<Expense> = {}): Expense {
  seq += 1
  return {
    id: `e${seq}`,
    group_id: 'home',
    description,
    notes: null,
    amount,
    currency: 'CAD',
    category: 'General',
    expense_date: date,
    payer_profile_id: 'alex',
    is_payment: false,
    split_method: 'equal',
    source: 'manual',
    import_batch_id: null,
    payment_method_id: null,
    receipt_path: null,
    created_by: 'alex',
    created_at: `${date}T12:00:00.000Z`,
    updated_at: `${date}T12:00:00.000Z`,
    deleted_at: null,
    ...extra,
  }
}

const methods: PaymentMethod[] = [
  { id: 'cash', label: 'Cash', kind: 'cash', color: '#64748b', sort_order: 1, archived_at: null, created_by: null, created_at: '2026-01-01T00:00:00.000Z' },
  { id: 'card', label: 'My card', kind: 'card', color: '#dc2626', sort_order: 2, archived_at: null, created_by: null, created_at: '2026-01-01T00:00:00.000Z' },
]

describe('overview maths', () => {
  it('moves by calendar month and lists recent months oldest first', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(recentMonths(3, '2026-01')).toEqual(['2025-11', '2025-12', '2026-01'])
  })

  it('scopes to a group, to friends, or to everything you take part in — never counting settle-ups', () => {
    const shares = new Map<string, ExpenseShare[]>()
    const sharesOf = (id: string) => shares.get(id) ?? []
    const list = [
      expense('2026-12-02', 'Groceries', 80),
      expense('2026-12-03', 'Campsite', 100, { group_id: 'trip' }),
      expense('2026-12-04', 'Concert', 60, { group_id: null }),
      expense('2026-12-05', 'Picnic', 40, { group_id: null, payer_profile_id: 'sam' }),
      expense('2026-12-06', 'Alex paid Sam', 25, { is_payment: true }),
      expense('2026-12-07', 'Deleted', 999, { deleted_at: '2026-12-08' }),
    ]
    shares.set(list[2]!.id, [{ expense_id: list[2]!.id, profile_id: 'alex', paid: 60, owed: 30 }, { expense_id: list[2]!.id, profile_id: 'sam', paid: 0, owed: 30 }])
    shares.set(list[3]!.id, [{ expense_id: list[3]!.id, profile_id: 'sam', paid: 40, owed: 20 }, { expense_id: list[3]!.id, profile_id: 'kim', paid: 0, owed: 20 }])
    const descriptions = (scope: Parameters<typeof scopeExpenses>[1]) => scopeExpenses(list, scope, 'alex', sharesOf).map((e) => e.description)
    expect(descriptions({ kind: 'group', id: 'trip' })).toEqual(['Campsite'])
    // "Friends" is everything kept outside groups; "everything" is the groups plus the ones you are in on.
    expect(descriptions({ kind: 'friends' })).toEqual(['Concert', 'Picnic'])
    expect(descriptions({ kind: 'all' })).toEqual(['Groceries', 'Campsite', 'Concert'])
  })

  it('sums a month and the part of it that falls to you', () => {
    const list = [expense('2026-12-02', 'Groceries', 80.1), expense('2026-12-03', 'Coffee', 4.25), expense('2026-11-30', 'Last month', 500)]
    const month = inMonth(list, '2026-12')
    const sharesOf = (id: string): ExpenseShare[] => list.map((e) => ({ expense_id: e.id, profile_id: 'alex', paid: e.amount, owed: e.amount / 2 })).filter((s) => s.expense_id === id)
    const summary = summarizeMonth('2026-12', month, 'alex', sharesOf, methods)
    expect(summary.totalCents).toBe(8435)
    expect(summary.myShareCents).toBe(4218)
    expect(summary.count).toBe(2)
    expect(summary.label).toBe('Dec')
  })

  it('compares with the same point of last month while a month is still running', () => {
    const lastMonth = [expense('2026-11-03', 'Early', 100), expense('2026-11-20', 'Later', 900)]
    const running = compareMonths(15000, lastMonth, '2026-12', '2026-12-10')
    expect(running).toEqual({ previousCents: 10000, diffCents: 5000, pct: 0.5, samePoint: true })
    const finished = compareMonths(15000, lastMonth, '2026-11', '2026-12-10')
    expect(finished.previousCents).toBe(100000)
    expect(finished.pct).toBe(-0.85)
    expect(finished.samePoint).toBe(false)
    expect(compareMonths(0, [], '2026-10', '2026-12-10').pct).toBeNull()
  })

  it('groups by category and by way of paying, biggest first', () => {
    const list = [expense('2026-12-01', 'a', 10, { category: 'Groceries' }), expense('2026-12-02', 'b', 30.5, { category: 'Dining out' }), expense('2026-12-03', 'c', 20, { category: 'Groceries' }), expense('2026-12-04', 'd', 5, { category: 'Made up category' })]
    const categories = byCategory(list)
    expect(categories.map((c) => [c.label, c.cents, c.count])).toEqual([
      ['Dining out', 3050, 1],
      ['Groceries', 3000, 2],
      ['Made up category', 500, 1],
    ])
    expect(categories[1]!.color).toBe('#10b981')
    const paid = byPaymentMethod([list[0]!, list[1]!, list[2]!], methods)
    expect(paid).toEqual([{ id: 'none', label: NO_METHOD, color: '#94a3b8', cents: 6050, count: 3 }])
    expect(byPaymentMethod([expense('2026-12-01', 'x', 12, { payment_method_id: 'card' })], methods)[0]).toMatchObject({ label: 'My card', color: '#dc2626', cents: 1200 })
  })

  it('puts two months side by side per category', () => {
    const now = [expense('2026-12-01', 'a', 120, { category: 'Groceries' }), expense('2026-12-02', 'b', 40, { category: 'Dining out' })]
    const before = [expense('2026-11-01', 'a', 100, { category: 'Groceries' }), expense('2026-11-02', 'b', 70, { category: 'Car' })]
    expect(compareCategories(now, before).map((c) => [c.category, c.nowCents, c.beforeCents, c.diffCents])).toEqual([
      ['Groceries', 12000, 10000, 2000],
      ['Dining out', 4000, 0, 4000],
      ['Car', 0, 7000, -7000],
    ])
  })

  it('builds a year with twelve months and the top categories kept apart', () => {
    const list = [
      expense('2026-01-05', 'a', 100, { category: 'Groceries' }),
      expense('2026-02-05', 'b', 200, { category: 'Groceries' }),
      expense('2026-02-06', 'c', 50, { category: 'Rent' }),
      expense('2026-03-05', 'd', 300, { category: 'Car' }),
      expense('2026-03-06', 'e', 1000, { category: 'Trips' }),
      expense('2025-12-31', 'last year', 9999),
    ]
    const year = yearInReview(2026, list, methods, 2)
    expect(year.months).toHaveLength(12)
    expect(year.totalCents).toBe(165000)
    expect(year.activeMonths).toBe(3)
    expect(year.averageMonthCents).toBe(55000)
    expect(year.topCategory?.id).toBe('Trips')
    expect(year.biggestExpense?.description).toBe('e')
    expect(year.legend.map((l) => l.label)).toEqual(['Trips', 'Car', 'Other'])
    expect(year.months[0]).toMatchObject({ label: 'Jan', totalCents: 10000, parts: [{ label: 'Other', cents: 10000 }] })
    expect(year.months[2]!.parts).toEqual([
      { id: 'Trips', label: 'Trips', color: '#94a3b8', cents: 100000, count: 1 },
      { id: 'Car', label: 'Car', color: '#ef4444', cents: 30000, count: 1 },
    ])
  })
})

describe('budgets', () => {
  const budgets: Budget[] = [
    { category: 'Groceries', monthly_amount: 500, updated_by: null, updated_at: '2026-01-01T00:00:00.000Z' },
    { category: 'Dining out', monthly_amount: 100, updated_by: null, updated_at: '2026-01-01T00:00:00.000Z' },
    { category: 'Unused', monthly_amount: 100, updated_by: null, updated_at: '2026-01-01T00:00:00.000Z' },
  ]
  const month = [expense('2026-12-02', 'a', 400, { category: 'Groceries' }), expense('2026-12-03', 'b', 150, { category: 'Dining out' }), expense('2026-12-04', 'settle', 500, { is_payment: true, category: 'Unused' })]

  it('marks overspent budgets and warns when the pace will overrun', () => {
    const [dining, groceries, unused] = budgetStatuses(month, budgets, 0.5)
    expect(dining).toMatchObject({ category: 'Dining out', limitCents: 10000, spentCents: 15000, remainingCents: -5000, used: 1.5, projectedCents: 30000, state: 'over' })
    expect(groceries).toMatchObject({ spentCents: 40000, used: 0.8, projectedCents: 80000, state: 'warning' })
    expect(unused).toMatchObject({ spentCents: 0, used: 0, projectedCents: 0, state: 'ok' })
  })

  it('does not project at the very start or once the month is over', () => {
    expect(budgetStatuses(month, budgets, 0.05).find((b) => b.category === 'Groceries')).toMatchObject({ projectedCents: null, state: 'ok' })
    expect(budgetStatuses(month, budgets, 1).find((b) => b.category === 'Groceries')).toMatchObject({ projectedCents: null, state: 'ok' })
  })

  it('offers categories without a budget, most used first', () => {
    expect(unbudgetedCategories(budgets, ['Car', 'Groceries', 'Phone'], ['Phone', 'Car', 'Groceries', 'Pet'])).toEqual(['Car', 'Phone', 'Pet'])
  })
})

describe('regular bills', () => {
  const today = '2026-12-16'
  const monthly = (day: string, description: string, amount: number, months: string[]) => months.map((m) => expense(`${m}-${day}`, description, amount, { category: 'TV/Phone/Internet' }))

  it('groups a biller by its name only', () => {
    expect(billKey('Hydro One #1234')).toBe('hydro one')
    expect(billKey('  NETFLIX  .COM ')).toBe('netflix com')
  })

  it('recognises a monthly bill and when it is due next', () => {
    const [bill] = detectRecurring(monthly('05', 'Internet', 79.95, ['2026-09', '2026-10', '2026-11', '2026-12']), today)
    expect(bill).toMatchObject({ description: 'Internet', cadence: 'monthly', typicalCents: 7995, latestCents: 7995, nextDate: '2027-01-05', occurrences: 4, monthlyCostCents: 7995, unusual: null, status: 'upcoming' })
  })

  it('allows a skipped month', () => {
    const [bill] = detectRecurring(monthly('05', 'Internet', 79.95, ['2026-08', '2026-09', '2026-11', '2026-12']), today)
    expect(bill).toMatchObject({ cadence: 'monthly', occurrences: 4, nextDate: '2027-01-05' })
  })

  it('flags a charge that is well above the usual one', () => {
    const list = [...monthly('09', 'Electricity', 74.12, ['2026-06', '2026-08', '2026-10']), expense('2026-12-09', 'Electricity', 118.6, { category: 'Utilities' })]
    const [bill] = detectRecurring(list, today)
    expect(bill).toMatchObject({ cadence: 'every 2 months', typicalCents: 7412, latestCents: 11860, monthlyCostCents: 3706, unusual: 'higher', nextDate: '2027-02-09' })
  })

  it('recognises a yearly bill', () => {
    const list = ['2024-05-10', '2025-05-10', '2026-05-10'].map((d) => expense(d, 'Car registration', 120, { category: 'Car' }))
    expect(detectRecurring(list, today)[0]).toMatchObject({ cadence: 'yearly', monthlyCostCents: 1000, nextDate: '2027-05-10' })
  })

  it('leaves out weekly habits and things seen too few times', () => {
    const habits = ['2026-11-25', '2026-12-02', '2026-12-09', '2026-12-16'].map((d) => expense(d, 'Grocery run', 50))
    const twice = monthly('05', 'Internet', 79.95, ['2026-11', '2026-12'])
    expect(detectRecurring([...habits, ...twice], today)).toEqual([])
  })

  it('lists a bill that was expected but not recorded first, as overdue', () => {
    const rent = monthly('01', 'Rent', 1850, ['2026-08', '2026-09', '2026-10', '2026-11'])
    const internet = monthly('12', 'Internet', 79.95, ['2026-09', '2026-10', '2026-11', '2026-12'])
    const bills = detectRecurring([...rent, ...internet], today)
    expect(bills.map((b) => [b.description, b.status])).toEqual([
      ['Rent', 'overdue'],
      ['Internet', 'upcoming'],
    ])
    expect(bills[0]!.nextDate).toBe('2026-12-01')
  })
})

describe('suggestions while typing', () => {
  const today = '2026-12-16'
  const history = [
    expense('2026-12-10', 'Internet', 79.95, { category: 'TV/Phone/Internet', payment_method_id: 'card' }),
    expense('2026-11-10', 'Internet', 79.95, { category: 'TV/Phone/Internet', payment_method_id: 'card' }),
    expense('2026-12-12', 'Grocery run', 84.35, { category: 'Groceries', payment_method_id: 'cash' }),
    expense('2026-12-05', 'Indian takeout', 41.6, { category: 'Dining out' }),
    expense('2026-12-14', 'Settle-up', 20, { is_payment: true }),
    expense('2026-06-01', 'Summer festival', 60, { category: 'Music' }),
  ]

  it('offers what is used most when nothing is typed', () => {
    expect(suggestEntries('', history, 3, today).map((s) => s.description)).toEqual(['Internet', 'Grocery run', 'Indian takeout'])
  })

  it('matches as you type, closest first, and tolerates word order', () => {
    expect(suggestEntries('int', history, 4, today).map((s) => s.description)).toEqual(['Internet'])
    expect(suggestEntries('run gro', history, 4, today)[0]?.description).toBe('Grocery run')
    expect(suggestEntries('zzz', history, 4, today)).toEqual([])
  })

  it('carries the category, amount and way of paying from last time', () => {
    expect(suggestEntries('internet', history, 1, today)[0]).toMatchObject({ category: 'TV/Phone/Internet', amountCents: 7995, payment_method_id: 'card', count: 2 })
    expect(lastEntryFor('INTERNET', history)).toBe(history[0])
    expect(lastEntryFor('nothing like this', history)).toBeNull()
  })
})

describe('search', () => {
  it('understands the amount and category shortcuts', () => {
    expect(parseQuery('coffee  >20  <100 #dining #nope')).toEqual({ text: 'coffee', categories: ['dining', 'nope'], minCents: 2000, maxCents: 10000 })
    expect(parseQuery('>=1,000.50')).toEqual({ text: '', categories: [], minCents: 100050, maxCents: null })
    expect(parseQuery('<abc coffee')).toEqual({ text: 'coffee', categories: [], minCents: null, maxCents: null })
  })

  const list = [
    expense('2026-12-02', 'Coffee beans', 19.99, { category: 'Groceries', group_id: 'home', payment_method_id: 'card', receipt_path: 'u/a.webp' }),
    expense('2026-12-03', 'Thai takeout', 41.6, { category: 'Dining out', group_id: 'home', notes: 'extra spicy' }),
    expense('2026-12-04', 'Concert tickets', 90, { category: 'Music', group_id: null, payer_profile_id: 'sam' }),
    expense('2026-12-05', 'Alex paid Sam', 25, { group_id: 'home', is_payment: true }),
    expense('2026-10-01', 'Old coffee', 5, { category: 'Groceries', group_id: 'home' }),
  ]
  const categoryName = (term: string) => CATEGORIES.find((c) => c.id.toLowerCase().startsWith(term))?.id ?? null
  const names = (filters: Partial<typeof DEFAULT_FILTERS>) =>
    searchExpenses(list, { ...DEFAULT_FILTERS, ...filters }, (e) => (e.payer_profile_id === 'sam' ? 'paid by Sam' : ''), categoryName).map((e) => e.description)

  it('leaves out settle-up payments unless asked', () => {
    expect(names({})).toEqual(['Concert tickets', 'Thai takeout', 'Coffee beans', 'Old coffee'])
    expect(names({ includePayments: true })[0]).toBe('Alex paid Sam')
  })

  it('finds by words in the description, notes or extra text', () => {
    expect(names({ q: 'coffee' })).toEqual(['Coffee beans', 'Old coffee'])
    expect(names({ q: 'spicy' })).toEqual(['Thai takeout'])
    expect(names({ q: 'sam' })).toEqual(['Concert tickets'])
    expect(names({ q: 'cof beans' })).toEqual(['Coffee beans'])
  })

  it('applies the filters', () => {
    expect(names({ category: 'Groceries' })).toEqual(['Coffee beans', 'Old coffee'])
    expect(names({ methodId: 'card' })).toEqual(['Coffee beans'])
    expect(names({ methodId: 'none' })).toEqual(['Concert tickets', 'Thai takeout', 'Old coffee'])
    expect(names({ group: 'none' })).toEqual(['Concert tickets'])
    expect(names({ payerId: 'sam' })).toEqual(['Concert tickets'])
    expect(names({ from: '2026-12-03', to: '2026-12-04' })).toEqual(['Concert tickets', 'Thai takeout'])
    expect(names({ minCents: 4000, maxCents: 9000 })).toEqual(['Concert tickets', 'Thai takeout'])
    expect(names({ receipt: 'y' })).toEqual(['Coffee beans'])
    expect(names({ q: '>40 #dining' })).toEqual(['Thai takeout'])
  })

  it('sorts by amount, date or name', () => {
    expect(names({ sort: 'largest' })).toEqual(['Concert tickets', 'Thai takeout', 'Coffee beans', 'Old coffee'])
    expect(names({ sort: 'amount' })[0]).toBe('Old coffee')
    expect(names({ sort: 'oldest' })[0]).toBe('Old coffee')
    expect(names({ sort: 'description' })[0]).toBe('Coffee beans')
  })

  it('counts the filters that narrow things down', () => {
    expect(activeFilterCount(DEFAULT_FILTERS)).toBe(0)
    expect(activeFilterCount({ ...DEFAULT_FILTERS, category: 'Groceries', from: '2026-01-01', minCents: 100, receipt: 'y' })).toBe(4)
  })
})

describe('excel export', () => {
  const list = [
    expense('2026-12-02', 'Coffee beans', 19.99, { category: 'Groceries', payment_method_id: 'card', receipt_path: 'u/a.webp' }),
    expense('2026-11-20', 'Thai takeout', 41.6, { category: 'Dining out' }),
    expense('2026-12-05', 'Settle-up', 25, { is_payment: true }),
    expense('2026-12-06', 'Deleted', 1, { deleted_at: '2026-12-07' }),
  ]
  const sharesOf = (id: string): ExpenseShare[] => list.filter((e) => e.id === id).map((e) => ({ expense_id: e.id, profile_id: 'alex', paid: e.amount, owed: e.amount / 2 }))

  it('writes one row per expense, newest first, with amounts as numbers', () => {
    const rows = expenseSheet(list, sharesOf, new Map([['alex', 'Alex']]), new Map([['home', 'Home']]), new Map([['card', 'My card']]), 'alex')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toMatchObject({ Date: '2026-12-05', Description: 'Settle-up', Category: 'Settle-up', Group: 'Home', 'Paid by': 'Alex', Amount: 25, 'Paid with': 'Not set', 'Your share': 12.5, Receipt: 'no' })
    expect(rows[2]).toMatchObject({ Date: '2026-11-20', Amount: 41.6, 'Split between': 'Alex $20.80', Source: 'Entered by hand' })
    expect(rows.find((r) => r.Description === 'Coffee beans')).toMatchObject({ 'Paid with': 'My card', Receipt: 'yes' })
  })

  it('sums months against categories and ways of paying, leaving empty cells empty', () => {
    expect(categorySheet(list)).toEqual([
      { Month: 'November 2026', 'Dining out': 41.6, Groceries: null, Total: 41.6 },
      { Month: 'December 2026', 'Dining out': null, Groceries: 19.99, Total: 19.99 },
    ])
    expect(methodSheet(list, methods)).toEqual([
      { Month: 'November 2026', 'My card': null, 'Not set': 41.6, Total: 41.6 },
      { Month: 'December 2026', 'My card': 19.99, 'Not set': null, Total: 19.99 },
    ])
  })
})
