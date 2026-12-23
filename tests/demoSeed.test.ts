import { describe, expect, it } from 'vitest'
import { DEMO_DINNER, DEMO_HOME, DEMO_PEOPLE, DEMO_SKI, DEMO_TRIP, buildDemoAllowedEmails, buildDemoBudgets, buildDemoExpenses, buildDemoGroups, buildDemoMembers, buildDemoPaymentMethods, buildDemoProfiles } from '../src/lib/store/demoSeed'
import type { Expense, ExpenseShare } from '../src/lib/types'
import { PAYMENT_CATEGORY } from '../src/lib/categories'
import { monthKey, toISODate, todayISO } from '../src/lib/dates'
import { toCents } from '../src/lib/money'
import { personStatus } from '../src/lib/people'
import { detectRecurring } from '../src/lib/recurring'

const { me, partner, sarah, anya } = DEMO_PEOPLE
const everyone = [me.id, partner.id, sarah.id, anya.id]
const sorted = (ids: string[]) => [...ids].sort()

/** Key of the month that is `monthsBack` months before this one. */
function monthBack(monthsBack: number): string {
  const d = new Date()
  d.setDate(1)
  d.setMonth(d.getMonth() - monthsBack)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** The bills the sample means to have, and nothing else that repeats. */
const BILLS = ['car insurance', 'dinner club', 'electricity bill', 'gym membership', 'internet', 'language app', 'phone bill', 'rent', 'streaming', 'transit pass', 'water bill']
const billKeys = (now: Date) => detectRecurring(buildDemoExpenses(now).expenses, toISODate(now)).map((b) => b.key).sort()

describe('the sample data', () => {
  const { expenses, shares } = buildDemoExpenses()
  const sharesOf = new Map<string, ExpenseShare[]>()
  for (const s of shares) sharesOf.set(s.expense_id, [...(sharesOf.get(s.expense_id) ?? []), s])

  it('has the four people, each in the state the app shows', () => {
    const allowed = buildDemoAllowedEmails()
    expect(buildDemoProfiles().map((p) => [p.name, personStatus(p, me.id, allowed)])).toEqual([
      ['Jane Doe', 'you'],
      ['Surya B', 'member'],
      ['Sarah H', 'invited'],
      ['Anya Z', 'friend'],
    ])
    expect(allowed.map((a) => a.email)).toEqual(['jane@example.com', 'surya.b@example.com', 'sarah.h@example.com'])
  })

  it('keeps the home to the two who share it, and puts all four on the ski trip and the dinner club', () => {
    const membersOf = (id: string) => sorted(buildDemoMembers().filter((m) => m.group_id === id).map((m) => m.profile_id))
    expect(buildDemoGroups().map((g) => [g.id, g.name])).toEqual([
      [DEMO_HOME, 'Home expenses'],
      [DEMO_TRIP, 'Camping trip'],
      [DEMO_SKI, 'Ski weekend'],
      [DEMO_DINNER, 'Dinner club'],
    ])
    expect(membersOf(DEMO_HOME)).toEqual(sorted([me.id, partner.id]))
    expect(membersOf(DEMO_TRIP)).toEqual(sorted([me.id, sarah.id, anya.id]))
    expect(membersOf(DEMO_SKI)).toEqual(sorted(everyone))
    expect(membersOf(DEMO_DINNER)).toEqual(sorted(everyone))
  })

  it('adds up on every expense, and names only people, groups and ways of paying it has', () => {
    const people = new Set(buildDemoProfiles().map((p) => p.id))
    const groups = new Set(buildDemoGroups().map((g) => g.id))
    const methods = new Set(buildDemoPaymentMethods().map((m) => m.id))
    const names = Object.values(DEMO_PEOPLE).map((p) => p.name)
    const idNamed = (name: string) => buildDemoProfiles().find((p) => p.name === name)!.id
    const counts = { payment: 0, alone: 0, threeOrMore: 0 }
    expect(expenses.length).toBeGreaterThan(250)
    for (const e of expenses) {
      expect(e.expense_date <= todayISO(), 'nothing is dated in the future').toBe(true)
      expect(people.has(e.payer_profile_id)).toBe(true)
      expect(e.created_by !== null && people.has(e.created_by)).toBe(true)
      if (e.group_id) expect(groups.has(e.group_id)).toBe(true)
      // A payment says who paid whom, by name, as the app words it; a purchase never names a person.
      if (e.is_payment) {
        const match = /^(.+) paid (.+)$/.exec(e.description)!
        expect(names).toContain(match[1])
        expect(names).toContain(match[2])
        expect(idNamed(match[2]!)).toBe((sharesOf.get(e.id) ?? []).find((r) => r.profile_id !== e.payer_profile_id)?.profile_id)
        expect(idNamed(match[1]!)).toBe(e.payer_profile_id)
      } else {
        expect(names.some((n) => e.description.includes(n.split(' ')[0]!)), e.description).toBe(false)
        if (e.payment_method_id) expect(methods.has(e.payment_method_id)).toBe(true)
      }
      const rows = sharesOf.get(e.id) ?? []
      expect(rows.length, 'every expense has shares').toBeGreaterThan(0)
      expect(new Set(rows.map((r) => r.profile_id)).size, 'nobody shares it twice').toBe(rows.length)
      expect(rows.every((r) => people.has(r.profile_id))).toBe(true)
      expect(rows.some((r) => r.profile_id === e.payer_profile_id), 'the payer is on it').toBe(true)
      expect(rows.reduce((s, r) => s + toCents(r.paid), 0)).toBe(toCents(e.amount))
      expect(rows.reduce((s, r) => s + toCents(r.owed), 0)).toBe(toCents(e.amount))
      expect(rows.filter((r) => r.paid > 0).map((r) => r.profile_id)).toEqual([e.payer_profile_id])
      if (e.is_payment) {
        counts.payment++
        expect(e.category).toBe(PAYMENT_CATEGORY)
        expect(rows).toHaveLength(2)
        expect(rows.find((r) => r.profile_id !== e.payer_profile_id)?.owed).toBe(e.amount)
      } else {
        expect(e.category).not.toBe(PAYMENT_CATEGORY)
        if (rows.length === 1) counts.alone++
        if (rows.length >= 3) counts.threeOrMore++
      }
    }
    // Some are one person's own, as new expenses are by default; many are shared.
    expect(counts.alone).toBeGreaterThan(80)
    expect(counts.threeOrMore).toBeGreaterThan(30)
    expect(counts.payment).toBeGreaterThan(0)
  })

  it('is the same on every load', () => {
    const shape = (list: Expense[]) => list.map((e) => [e.expense_date, e.description, e.category, e.amount, e.payer_profile_id, e.payment_method_id])
    expect(shape(buildDemoExpenses().expenses)).toEqual(shape(expenses))
  })

  it('charges rent of $1,000 every month, and finds it and the other bills as regular', () => {
    const rent = expenses.filter((e) => e.category === 'Home rent')
    expect(rent.length).toBeGreaterThanOrEqual(11)
    for (const e of rent) expect(e.amount).toBe(1000)
    const bills = Object.fromEntries(detectRecurring(expenses, todayISO()).map((b) => [b.key, b]))
    expect(bills.rent).toMatchObject({ cadence: 'monthly', typicalCents: 100000, latestCents: 100000, unusual: null })
    expect(bills.internet).toMatchObject({ cadence: 'monthly', typicalCents: 7995 })
    expect(bills['electricity bill']).toMatchObject({ cadence: 'every 2 months', unusual: 'higher' })
    expect(bills['water bill']).toMatchObject({ cadence: 'quarterly' })
    expect(bills['dinner club']).toMatchObject({ cadence: 'monthly' })
  })

  it('shows those bills and only those, whatever day it is', () => {
    // Every twelfth day for two years, from today.
    for (let day = 0; day < 730; day += 12) expect(billKeys(new Date(new Date().getTime() + day * 86400000))).toEqual(BILLS)
  })

  it('spreads a month over many categories and every way of paying', () => {
    const lastMonth = monthBack(1)
    const month = expenses.filter((e) => !e.is_payment && monthKey(e.expense_date) === lastMonth)
    expect(month.length).toBeGreaterThan(20)
    const total = month.reduce((s, e) => s + toCents(e.amount), 0)
    const byCategory = new Map<string, number>()
    const byMethod = new Map<string, number>()
    for (const e of month) {
      byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + toCents(e.amount))
      byMethod.set(e.payment_method_id!, (byMethod.get(e.payment_method_id!) ?? 0) + toCents(e.amount))
    }
    expect(byCategory.size).toBeGreaterThanOrEqual(12)
    expect([...byMethod.keys()].sort()).toEqual(sorted(buildDemoPaymentMethods().map((m) => m.id)))
    // Rent is the biggest single thing, but it is under a third of the month, and no one way of paying is half of it.
    expect(byCategory.get('Home rent')).toBe(100000)
    expect(100000 / total).toBeLessThan(0.34)
    expect(100000 / total).toBeGreaterThan(0.2)
    for (const [id, cents] of byMethod) expect(cents / total, `${id} is not most of the month`).toBeLessThan(0.5)
  })

  it('settles up at the end of every month but this one, in each group and between friends', () => {
    const dateOf = new Map(expenses.map((e) => [e.id, e.expense_date]))
    // A group keeps score by what each person is owed overall…
    const net = new Map<string, Map<string, number>>()
    // …and friends, outside groups, by what each one owes each other one.
    const owed = new Map<string, Map<string, number>>()
    for (const e of expenses) {
      const scope = `${monthKey(dateOf.get(e.id)!)}|${e.group_id ?? ''}`
      const month = net.get(scope) ?? new Map<string, number>()
      const pairs = owed.get(scope) ?? new Map<string, number>()
      for (const s of sharesOf.get(e.id) ?? []) {
        month.set(s.profile_id, (month.get(s.profile_id) ?? 0) + toCents(s.paid) - toCents(s.owed))
        if (s.profile_id !== e.payer_profile_id) {
          const key = `${s.profile_id}|${e.payer_profile_id}`
          pairs.set(key, (pairs.get(key) ?? 0) + toCents(s.owed))
        }
      }
      net.set(scope, month)
      owed.set(scope, pairs)
    }
    const thisMonth = monthBack(0)
    // Only the month still going on has anything open, and it has several groups' worth.
    const open = [...net].filter(([, m]) => [...m.values()].some((n) => n !== 0)).map(([scope]) => scope)
    expect(open.length).toBeGreaterThan(2)
    expect(open.every((scope) => scope.startsWith(thisMonth))).toBe(true)
    // Between friends every pair is square at the end of a month too.
    for (const [scope, pairs] of owed) {
      if (scope.startsWith(thisMonth) || !scope.endsWith('|')) continue
      for (const [key, cents] of pairs) {
        const [a, b] = key.split('|')
        expect(cents, `${scope}: ${key}`).toBe(pairs.get(`${b}|${a}`) ?? 0)
      }
    }
    // The settling is there to see: a good number of payments, each filed where it belongs.
    const payments = expenses.filter((e) => e.is_payment)
    expect(payments.length).toBeGreaterThan(30)
    expect(payments.some((p) => p.group_id === DEMO_HOME)).toBe(true)
    expect(payments.some((p) => p.group_id === null)).toBe(true)
  })

  it('has a whole year behind it, with budgets on categories that are spent on', () => {
    for (let back = 0; back < 11; back++) expect(expenses.some((e) => monthKey(e.expense_date) === monthBack(back)), `month ${back} back has expenses`).toBe(true)
    const categories = new Set(expenses.map((e) => e.category))
    for (const b of buildDemoBudgets()) {
      expect(categories.has(b.category)).toBe(true)
      expect(b.monthly_amount).toBeGreaterThan(0)
    }
  })
})
