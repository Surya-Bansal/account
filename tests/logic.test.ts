import { describe, expect, it } from 'vitest'
import { BalanceGraph, simplifyDebts } from '../src/lib/balance'
import { buildShares, computeOwed, validateSplit } from '../src/lib/split'
import { formatMoney, parseMoneyInput, splitEvenly, toCents } from '../src/lib/money'
import { describeExpenseChanges } from '../src/lib/activity'
import type { Expense, ExpenseShare } from '../src/lib/types'

const share = (expense_id: string, profile_id: string, paid: number, owed: number): ExpenseShare => ({ expense_id, profile_id, paid, owed })

describe('money', () => {
  it('converts to cents without float drift', () => {
    expect(toCents(0.1 + 0.2)).toBe(30)
    expect(toCents(1178.87)).toBe(117887)
    expect(toCents(589.44)).toBe(58944)
  })

  it('formats CAD with the $ sign', () => {
    expect(formatMoney(618651)).toBe('$6,186.51')
    expect(formatMoney(-210000)).toBe('-$2,100.00')
    expect(formatMoney(5, 'CAD', { signed: true })).toBe('+$0.05')
    expect(formatMoney(123456, 'USD')).toContain('US$1,234.56')
  })

  it('parses what people type', () => {
    expect(parseMoneyInput('1,234.56')).toBe(123456)
    expect(parseMoneyInput('$12')).toBe(1200)
    expect(parseMoneyInput('12.5')).toBe(1250)
    expect(parseMoneyInput('-3.00')).toBe(-300)
    expect(parseMoneyInput('abc')).toBeNull()
    expect(parseMoneyInput('')).toBeNull()
  })

  it('splits evenly with leftover pennies going to the first people', () => {
    expect(splitEvenly(117887, 2)).toEqual([58944, 58943])
    expect(splitEvenly(100, 3)).toEqual([34, 33, 33])
    expect(splitEvenly(0, 4)).toEqual([0, 0, 0, 0])
  })
})

describe('splits', () => {
  const base = { amountCents: 10000, participants: ['a', 'b', 'c'], method: 'equal' as const, payers: [{ profile_id: 'a', amount: 10000 }] }

  it('splits equally and always totals exactly', () => {
    const owed = computeOwed({ ...base, method: 'equal' })
    expect(owed).toEqual({ a: 3334, b: 3333, c: 3333 })
    expect(Object.values(owed).reduce((s, v) => s + v, 0)).toBe(10000)
  })

  it('rejects exact amounts that do not add up', () => {
    expect(validateSplit({ ...base, method: 'exact', values: { a: 5000, b: 3000, c: 1000 } })).toBe('The owed amounts must add up to the total.')
    expect(validateSplit({ ...base, method: 'exact', values: { a: 5000, b: 3000, c: 2000 } })).toBeNull()
  })

  it('allocates percentages without losing pennies', () => {
    const owed = computeOwed({ ...base, method: 'percent', values: { a: 33.33, b: 33.33, c: 33.34 } })
    expect(owed).toEqual({ a: 3333, b: 3333, c: 3334 })
    expect(validateSplit({ ...base, method: 'percent', values: { a: 33.33, b: 33.33, c: 33.34 } })).toBeNull()
    expect(validateSplit({ ...base, method: 'percent', values: { a: 50, b: 50, c: 0 } })).toBeNull()
    expect(validateSplit({ ...base, method: 'percent', values: { a: 50, b: 40, c: 0 } })).toBe('Percentages must add up to 100%.')
  })

  it('allocates by shares proportionally', () => {
    const owed = computeOwed({ ...base, method: 'shares', values: { a: 2, b: 1, c: 1 } })
    expect(owed).toEqual({ a: 5000, b: 2500, c: 2500 })
  })

  it('supports several people paying', () => {
    const input = { amountCents: 9000, participants: ['a', 'b', 'c'], method: 'equal' as const, payers: [{ profile_id: 'a', amount: 6000 }, { profile_id: 'b', amount: 3000 }] }
    const shares = buildShares(input)
    expect(shares).toEqual([
      { profile_id: 'a', paid: 6000, owed: 3000 },
      { profile_id: 'b', paid: 3000, owed: 3000 },
      { profile_id: 'c', paid: 0, owed: 3000 },
    ])
    expect(validateSplit({ ...input, payers: [{ profile_id: 'a', amount: 5000 }, { profile_id: 'b', amount: 3000 }] })).toBe('The amounts paid must add up to the total.')
    expect(validateSplit({ ...base, participants: [] })).toBe('Pick at least one person to split with.')
  })
})

describe('balances', () => {
  it('makes everyone owe the payer', () => {
    const g = new BalanceGraph()
    g.addExpense([share('1', 'surya', 0, 7586), share('1', 'sahi', 119.57, 43.71)])
    expect(g.settlements()).toEqual([{ from: 'surya', to: 'sahi', amount: 7586 }])
    expect(g.between('surya', 'sahi')).toBe(7586)
    expect(g.netByPerson().get('sahi')).toBe(7586)
  })

  it('nets a payment against what is owed', () => {
    const g = new BalanceGraph()
    g.addExpense([share('1', 'surya', 0, 1200), share('1', 'sahi', 2400, 1200)]) // Sahi paid rent
    g.addExpense([share('2', 'surya', 1200, 0), share('2', 'sahi', 0, 1200)]) // Surya paid Sahi back
    expect(g.settlements()).toEqual([])
    expect(g.netByPerson().get('surya')).toBe(0)
  })

  it('keeps multi-payer expenses correct', () => {
    const g = new BalanceGraph()
    g.addExpense([share('1', 'a', 60, 50), share('1', 'b', 40, 50)])
    expect(g.settlements()).toEqual([{ from: 'b', to: 'a', amount: 1000 }])
  })

  it('collapses two-way debts', () => {
    const g = new BalanceGraph()
    g.addExpense([share('1', 'a', 0, 30), share('1', 'b', 100, 70)])
    g.addExpense([share('2', 'a', 50, 20), share('2', 'b', 0, 30)])
    expect(g.settlements()).toEqual([])
  })

  it('simplifies group debts', () => {
    const transfers = simplifyDebts(new Map([['a', -90], ['b', 30], ['c', 60]]))
    expect(transfers).toEqual([
      { from: 'a', to: 'c', amount: 60 },
      { from: 'a', to: 'b', amount: 30 },
    ])
    const total = transfers.reduce((s, t) => s + t.amount, 0)
    expect(total).toBe(90)
  })
})

describe('activity', () => {
  const expense = (patch: Partial<Expense>): Expense => ({
    id: 'e1', group_id: null, description: 'Costco', notes: null, amount: 87.43, currency: 'CAD', category: 'Groceries',
    expense_date: '2026-04-12', payer_profile_id: 'alex', is_payment: false, split_method: 'equal', source: 'manual',
    import_batch_id: null, payment_method_id: null, receipt_path: null, created_by: 'alex', created_at: '', updated_at: '', deleted_at: null, ...patch,
  })

  it('lists what changed in plain words', () => {
    const before = expense({})
    const after = expense({ amount: 97.43, description: 'Costco + gas' })
    const changes = describeExpenseChanges(before, after, [share('e1', 'surya', 0, 43.71)], [share('e1', 'surya', 0, 48.71)])
    expect(changes).toEqual(['description: "Costco" → "Costco + gas"', 'amount: $87.43 → $97.43', 'split changed'])
    expect(describeExpenseChanges(before, before, [share('e1', 'surya', 0, 43.71)], [share('e1', 'surya', 0, 43.71)])).toEqual([])
  })
})
