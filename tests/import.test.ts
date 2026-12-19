import { describe, expect, it } from 'vitest'
import { parseCsv } from '../src/lib/import/csv'
import {
  buildExportShares,
  guessProfileForColumn,
  householdExpenses,
  householdNotes,
  isSettlement,
  parseExpenseExport,
  payerFromExport,
  paymentDescription,
  planHousehold,
  sharedExpenses,
} from '../src/lib/import/expenseExport'
import { BalanceGraph } from '../src/lib/balance'
import { PAYMENT_CATEGORY } from '../src/lib/categories'
import { fromCents } from '../src/lib/money'
import { buildShares, validateSplit } from '../src/lib/split'
import type { ExpenseInput } from '../src/lib/store/types'
import { fingerprint } from '../src/lib/import/fingerprint'
import type { ExpenseShare, MerchantRule, Profile } from '../src/lib/types'
import { createMatcher, ruleKeyFor } from '../src/lib/import/match'
import { lookupDirectory } from '../src/lib/import/directory'
import { diceSimilarity, normalizeDescriptor } from '../src/lib/import/normalize'

/** The shares the app would store for each expense, having checked each one the way a save does. */
function savedShares(inputs: ExpenseInput[]): ExpenseShare[][] {
  return inputs.map((input) => {
    const split = { amountCents: input.amountCents, participants: input.participants, method: input.method, payers: input.payers, values: input.values }
    expect(validateSplit(split), input.description).toBeNull()
    // Stored the way the app stores them: dollars.
    return buildShares(split).map((s) => ({ expense_id: input.new_id!, profile_id: s.profile_id, paid: fromCents(s.paid), owed: fromCents(s.owed) }))
  })
}

describe('CSV export of expenses', () => {
  const csv = [
    'Date,Description,Category,Cost,Currency,Alex Reed,Sammy',
    '',
    '2025-03-18,Beach house,Home rent,1000.00,CAD,-500.00,500.00',
    '2025-03-18,Bookshelf,Furniture,234.45,CAD,117.23,-117.23',
    '2025-04-03,Alex R. paid Sam,Payment,500.00,CAD,500.00,-500.00',
    '2026-04-16,Food truck,Dining out,21.13,CAD,0.00,0.00',
    '2026-05-17,Grocery store,Groceries,73.29,CAD,73.29,-73.29',
    '2026-04-27,"Market 3, 9 jun",Groceries,48.15,CAD,-24.08,24.08',
    '',
    '2026-12-16,Total balance, , ,CAD,-1234.56,1234.56',
    '',
  ].join('\n')
  const parsed = parseExpenseExport(parseCsv(csv))
  const mapping = { 'Alex Reed': 'alex', Sammy: 'sam' }

  it('finds the member columns and rows', () => {
    expect(parsed.personColumns).toEqual(['Alex Reed', 'Sammy'])
    expect(parsed.rows).toHaveLength(6)
    expect(parsed.currency).toBe('CAD')
    expect(parsed.totalBalance).toEqual([
      { column: 'Alex Reed', cents: -123456 },
      { column: 'Sammy', cents: 123456 },
    ])
    expect(parsed.rows.map((r) => r.category)).toEqual(['Home rent', 'Furniture', 'Payment', 'Dining out', 'Groceries', 'Groceries'])
  })

  it('rebuilds who paid and who owed from the net columns', () => {
    const beachHouse = buildExportShares(parsed.rows[0]!, mapping, { defaultPayerProfileId: 'alex' })
    expect(beachHouse.payerProfileId).toBe('sam')
    expect(beachHouse.participants).toEqual([
      { column: 'Sammy', profile_id: 'sam', paid: 1000, owed: 500 },
      { column: 'Alex Reed', profile_id: 'alex', paid: 0, owed: 500 },
    ])

    const bookshelf = buildExportShares(parsed.rows[1]!, mapping, { defaultPayerProfileId: 'alex' })
    // 234.45 / 2 = 117.225: the export rounds both halves away from zero, so the payer's own
    // share is whatever is left — a cent less than the exported half.
    expect(bookshelf.participants).toEqual([
      { column: 'Alex Reed', profile_id: 'alex', paid: 234.45, owed: 117.22 },
      { column: 'Sammy', profile_id: 'sam', paid: 0, owed: 117.23 },
    ])

    const payment = buildExportShares(parsed.rows[2]!, mapping, { defaultPayerProfileId: 'alex' })
    expect(payment.payerProfileId).toBe('alex')
    expect(payment.participants).toEqual([
      { column: 'Alex Reed', profile_id: 'alex', paid: 500, owed: 0 },
      { column: 'Sammy', profile_id: 'sam', paid: 0, owed: 500 },
    ])

    const personal = buildExportShares(parsed.rows[3]!, mapping, { defaultPayerProfileId: 'alex' })
    expect(personal.payerProfileId).toBe('alex')
    expect(personal.participants[0]).toMatchObject({ paid: 21.13, owed: 21.13 })

    const full = buildExportShares(parsed.rows[4]!, mapping, { defaultPayerProfileId: 'sam' })
    expect(full.participants).toEqual([
      { column: 'Alex Reed', profile_id: 'alex', paid: 73.29, owed: 0 },
      { column: 'Sammy', profile_id: 'sam', paid: 0, owed: 73.29 },
    ])
  })

  it('reproduces the exported balances exactly', () => {
    const graph = new BalanceGraph()
    for (const row of parsed.rows) {
      const draft = buildExportShares(row, mapping, { defaultPayerProfileId: 'alex' })
      graph.addExpense(draft.participants.map((p) => ({ expense_id: String(row.line), profile_id: p.profile_id, paid: p.paid, owed: p.owed })))
    }
    const expected = parsed.rows.reduce((s, r) => s + r.nets[0]!.cents, 0)
    expect(expected).toBe(16644)
    expect(graph.netByPerson().get('alex')).toBe(expected)
    expect(graph.netByPerson().get('sam')).toBe(-expected)
  })

  it('renames imported payments after the people here, going by the amounts', () => {
    const names: Record<string, string> = { alex: 'Alex', sam: 'Sam' }
    const nameOf = (id: string) => names[id]
    // The export wrote "Alex R. paid Sam"; the positive net is the one who paid.
    expect(paymentDescription(parsed.rows[2]!, mapping, nameOf)).toBe('Alex paid Sam')
    expect(paymentDescription(parsed.rows[0]!, mapping, nameOf)).toBe('Beach house')
    const noted = { ...parsed.rows[2]!, description: 'Rent settlement for March' }
    expect(paymentDescription(noted, mapping, nameOf)).toBe('Rent settlement for March')
    // If one side was skipped in the mapping there is nobody to name, so keep the original.
    expect(paymentDescription(parsed.rows[2]!, { Sammy: 'sam' }, nameOf)).toBe('Alex R. paid Sam')
  })

  it('rejects files that are not expense exports', () => {
    expect(() => parseSpreadsheet()).toThrow(/expense export/)
  })
  function parseSpreadsheet() {
    return parseExpenseExport(parseCsv('a,b\n1,2'))
  }

  it('guesses which profile a column belongs to', () => {
    const profiles = [
      { id: 'alex', name: 'Alex' },
      { id: 'sam', name: 'Sam' },
      { id: 'sana', name: 'Sana' },
    ] as Profile[]
    expect(guessProfileForColumn('Alex Reed', profiles)).toMatchObject({ profile: { id: 'alex' }, score: 1 })
    // "Sana" is a nickname of Sandra: a weak guess the user confirms in the wizard.
    expect(guessProfileForColumn('Sandra', profiles)).toMatchObject({ profile: { id: 'sana' } })
    expect(guessProfileForColumn('Robin H.', profiles)).toBeNull()
  })
})

describe('bringing an export in as the household’s own expenses', () => {
  const csv = [
    'Date,Description,Category,Cost,Currency,Alex Reed,Sammy',
    '2025-03-18,Beach house,Rent,1000.00,CAD,-500.00,500.00',
    '2025-03-18,Bookshelf,Furniture,234.45,CAD,117.23,-117.23',
    '2025-04-03,Alex R. paid Sam,Payment,500.00,CAD,500.00,-500.00',
    '2025-04-29,Settle all balances,General,300.00,CAD,-300.00,300.00',
    '2026-04-16,Food truck,Dining out,21.13,CAD,0.00,0.00',
    '2026-05-02,Kite flying,Sports gear,10.00,CAD,5.00,-5.00',
    '2026-05-17,Granola,Groceries,73.29,CAD,73.29,-73.29',
    '2026-12-16,Total balance, , ,CAD,-1234.56,1234.56',
  ].join('\n')
  const parsed = parseExpenseExport(parseCsv(csv))
  const mapping = { 'Alex Reed': 'alex', Sammy: 'sam' }
  const opts = { alwaysMe: false, meId: 'alex', fallbackPayerProfileId: 'alex' }
  const when = { groupId: 'home', batchId: 'batch', today: '2026-12-19', now: '2026-12-19T12:00:00.000Z' }
  const nameOf = (id: string) => ({ alex: 'Alex', sam: 'Sam' })[id]

  it('tells a settle-up typed up as an expense from real spending', () => {
    expect(isSettlement('Payment', 'Alex R. paid Sam')).toBe(true)
    expect(isSettlement('General', 'Settle all balances')).toBe(true)
    expect(isSettlement('Groceries', 'Costco run')).toBe(false)
    expect(isSettlement('General', 'Settling into the new flat')).toBe(false)
    // Both kinds come out of the parser as payments, filed under Payment.
    expect(parsed.rows.filter((r) => r.isPayment).map((r) => r.description)).toEqual(['Alex R. paid Sam', 'Settle all balances'])
    expect(parsed.rows.filter((r) => r.isPayment).every((r) => r.category === PAYMENT_CATEGORY)).toBe(true)
  })

  it('puts one person on each expense — whoever paid — and leaves settle-ups out', () => {
    const plan = planHousehold(parsed, mapping, opts)
    expect(plan.rows.map((r) => [r.row.description, r.payerProfileId, r.assumed])).toEqual([
      ['Beach house', 'sam', false],
      ['Bookshelf', 'alex', false],
      ['Food truck', 'alex', true],
      ['Kite flying', 'alex', false],
      ['Granola', 'alex', false],
    ])
    expect(plan.leftOut).toBe(2)
    expect(plan.unmapped).toBe(0)
    // The cost of every real expense, whole: 1000 + 234.45 + 21.13 + 10 + 73.29.
    expect(plan.total).toBe(133887)
    expect(plan.paidBy).toEqual([
      { profile_id: 'sam', cents: 100000, count: 1 },
      { profile_id: 'alex', cents: 33887, count: 4 },
    ])
    expect(Object.fromEntries(plan.byCategory)).toEqual({ 'Home rent': 100000, Furniture: 23445, Groceries: 7329, 'Dining out': 2113, General: 1000 })
  })

  it('saves rows that owe nobody anything', () => {
    const inputs = householdExpenses(planHousehold(parsed, mapping, opts), when)
    expect(inputs).toHaveLength(5)
    expect(inputs.every((e) => e.is_payment === false && e.source === 'csv_import' && e.group_id === 'home' && e.import_batch_id === 'batch')).toBe(true)
    expect(inputs.map((e) => e.participants)).toEqual([['sam'], ['alex'], ['alex'], ['alex'], ['alex']])
    const beachHouse = inputs[0]!
    expect(beachHouse.description).toBe('Beach house')
    expect(beachHouse.date).toBe('2025-03-18')
    expect(beachHouse.created_at?.startsWith('2025-03-18')).toBe(true)
    // Whoever is on an expense paid it all and bears it all, so every balance stays at zero.
    const graph = new BalanceGraph()
    for (const shares of savedShares(inputs)) graph.addExpense(shares)
    expect([...graph.netByPerson().values()]).toEqual([0, 0])
    expect(graph.settlements()).toEqual([])
  })

  it('can put everything under the name of the person importing', () => {
    const plan = planHousehold(parsed, {}, { ...opts, alwaysMe: true, fallbackPayerProfileId: null })
    expect(plan.rows).toHaveLength(5)
    expect(plan.rows.every((r) => r.payerProfileId === 'alex' && !r.assumed)).toBe(true)
    expect(plan.unmapped).toBe(0)
  })

  it('falls back to the chosen person when the payer is not matched, and counts what cannot come in', () => {
    // Sammy is left out, so the beach house has nobody who paid according to the file.
    const partly = planHousehold(parsed, { 'Alex Reed': 'alex' }, opts)
    expect(partly.rows.find((r) => r.row.description === 'Beach house')).toMatchObject({ payerProfileId: 'alex', assumed: true })
    expect(partly.rows.find((r) => r.row.description === 'Bookshelf')).toMatchObject({ payerProfileId: 'alex', assumed: false })
    // Nobody matched and nobody chosen: nothing can come in, and it is counted rather than lost.
    const none = planHousehold(parsed, {}, { ...opts, fallbackPayerProfileId: null })
    expect(none.rows).toEqual([])
    expect(none.unmapped).toBe(5)
    expect(none.leftOut).toBe(2)
  })

  it('reads who paid off the amounts', () => {
    expect(payerFromExport(parsed.rows[0]!, mapping)).toBe('sam')
    expect(payerFromExport(parsed.rows[1]!, mapping)).toBe('alex')
    expect(payerFromExport(parsed.rows[4]!, mapping)).toBeNull()
    // Nobody matched: no payer, rather than a placeholder.
    expect(payerFromExport(parsed.rows[0]!, {})).toBeNull()
  })

  it('says what had to be assumed', () => {
    const plan = planHousehold(parsed, mapping, opts)
    const notes = (description: string) => householdNotes(plan.rows.find((r) => r.row.description === description)!, nameOf)
    expect(notes('Bookshelf')).toEqual([])
    expect(notes('Food truck')).toEqual(['The file does not say who paid; recorded as paid by Alex'])
    expect(notes('Kite flying')).toEqual(['Unknown category "Sports gear" — filed as General'])
  })
})

describe('bringing an export in shared, with balances', () => {
  const csv = [
    'Date,Description,Category,Cost,Currency,Alex Reed,Sammy',
    '2025-03-18,Beach house,Rent,1000.00,CAD,-500.00,500.00',
    '2025-04-03,Alex R. paid Sam,Payment,200.00,CAD,200.00,-200.00',
    '2025-04-29,Settle all balances,General,300.00,CAD,300.00,-300.00',
  ].join('\n')
  const parsed = parseExpenseExport(parseCsv(csv))
  const when = { groupId: 'trip', batchId: 'batch', today: '2026-12-19', now: '2026-12-19T12:00:00.000Z' }
  const nameOf = (id: string) => ({ alex: 'Alex', sam: 'Sam' })[id]

  it('keeps who paid and who owes what, with settle-ups as payments', () => {
    const inputs = sharedExpenses(parsed, { 'Alex Reed': 'alex', Sammy: 'sam' }, { ...when, defaultPayerProfileId: 'alex', nameOf })
    expect(inputs.map((e) => [e.description, e.is_payment, e.category])).toEqual([
      ['Beach house', false, 'Home rent'],
      ['Alex paid Sam', true, 'Payment'],
      ['Settle all balances', true, 'Payment'],
    ])
    // Alex owed 500 for the beach house, then paid 200 and settled 300: the books are square, and
    // neither the payment nor the settle-up counts as spending.
    const graph = new BalanceGraph()
    for (const shares of savedShares(inputs)) graph.addExpense(shares)
    expect([...graph.netByPerson().values()]).toEqual([0, 0])
    expect(inputs.filter((e) => !e.is_payment).map((e) => e.amountCents)).toEqual([100000])
  })

  it('leaves no trace of a person who was skipped', () => {
    const inputs = sharedExpenses(parsed, { 'Alex Reed': 'alex' }, { ...when, defaultPayerProfileId: 'alex', nameOf })
    expect(inputs).toHaveLength(3)
    expect(JSON.stringify(inputs)).not.toContain('__skip')
    expect(inputs.flatMap((e) => e.participants).every((id) => id === 'alex')).toBe(true)
  })
})

describe('fingerprint', () => {
  it('is stable across files and insensitive to merchant noise', async () => {
    const a = await fingerprint({ date: '2026-04-12', amountCents: 8743, description: 'COSTCO WHOLESALE #1010 ON' })
    const b = await fingerprint({ date: '2026-04-12', amountCents: 8743, description: 'Costco Wholesale 0101 ON' })
    const c = await fingerprint({ date: '2026-04-12', amountCents: 8744, description: 'COSTCO WHOLESALE #1010 ON' })
    expect(a).toBe(b)
    expect(a).not.toBe(c)
    expect(a).toHaveLength(64)
  })
})

describe('descriptor normalisation', () => {
  it('picks the merchant key out of bank noise', () => {
    expect(normalizeDescriptor('SQ *ROSEWOOD KITCHEN  TORONTO ON')).toMatchObject({ key: 'ROSEWOOD', key2: 'ROSEWOODKITCHEN', display: 'Rosewood Kitchen Toronto' })
    expect(normalizeDescriptor('WM SUPERCENTRE #3211').key).toBe('WALMART')
    expect(normalizeDescriptor('COSTCO WHOLESALE #1010').key).toBe('COSTCO')
    expect(normalizeDescriptor('NO FRILLS #0453').key).toBe('NOFRILLS')
    expect(normalizeDescriptor('PAYPAL *UBEREATS 415').key).toBe('UBEREATS')
    expect(normalizeDescriptor('PETRO-CANADA 70001234').key).toBe('PETROCANADA')
    expect(normalizeDescriptor('1234 5678').key).toBe('')
    expect(normalizeDescriptor('WM SUPERCENTER').key).toBe('WALMART')
  })

  it('measures similarity', () => {
    expect(diceSimilarity('COSTCO', 'COSTCO')).toBe(1)
    expect(diceSimilarity('ROSEWOOD', 'ROSEWOODS')).toBeGreaterThan(0.8)
    expect(diceSimilarity('COSTCO', 'DOLLARAMA')).toBeLessThan(0.2)
  })

  it('knows common Canadian merchants', () => {
    expect(lookupDirectory('NOFRILLS')?.display).toBe('No Frills')
    expect(lookupDirectory('WM')?.display).toBe('Walmart')
    expect(lookupDirectory('TIMHORTONS')?.category).toBe('Dining out')
    expect(lookupDirectory('PETROCANADA')?.category).toBe('Gas/fuel')
    expect(lookupDirectory('ENBRIDGE')?.category).toBe('Heat/gas')
    expect(lookupDirectory('UNKNOWNMART')).toBeNull()
  })
})

describe('merchant matching', () => {
  const history = [
    { id: '1', description: 'Costco', category: 'Groceries', amount: 87.43, expense_date: '2026-04-12' },
    { id: '2', description: 'Costco rosewood nofrills', category: 'Groceries', amount: 203.18, expense_date: '2026-06-11' },
    { id: '3', description: 'Costco', category: 'Household supplies', amount: 219.5, expense_date: '2025-10-22' },
    { id: '4', description: 'Nofrills Mar 25 to 30', category: 'Groceries', amount: 71.35, expense_date: '2026-03-31' },
    { id: '5', description: 'Rosewood', category: 'Dining out', amount: 38.2, expense_date: '2025-10-28' },
    { id: '6', description: 'Settle all balances', category: 'Payment', amount: 1, expense_date: '2026-01-01' },
  ]
  const rule = (patch: Partial<MerchantRule>): MerchantRule => ({
    id: 'r1', key: 'ROSEWOOD', match_names: ['SQ *ROSEWOOD'], description: 'Rosewood', category: 'Dining out', group_id: null,
    payer_profile_id: null, ignore: false, use_count: 1, created_by: null, last_used_at: null, created_at: '', updated_at: '', ...patch,
  })

  it('learns from your own expense names', () => {
    const m = createMatcher({ rules: [], history })
    const costco = m.suggest('COSTCO WHOLESALE 0123 ON')
    expect(costco.source).toBe('history')
    expect(costco.description).toBe('Costco')
    expect(costco.category).toBe('Groceries')
    expect(costco.score).toBeGreaterThanOrEqual(0.9)

    const nofrills = m.suggest('NOFRILLS #0453')
    // Your past expenses decide the category; the directory lends its tidier spelling.
    expect(nofrills).toMatchObject({ source: 'history', description: 'No Frills', category: 'Groceries' })

    // Nothing similar in history and not a chain: fall back to a tidy name and no category.
    const unknown = m.suggest('NORTHGATE CLEANERS HALIFAX')
    expect(unknown.source).toBe('none')
    expect(unknown.description).toBe('Northgate Cleaners Halifax')
  })

  it('prefers a rule you saved over history', () => {
    const m = createMatcher({ rules: [rule({ ignore: false })], history })
    expect(m.suggest('SQ *ROSEWOOD KITCHEN')).toMatchObject({ source: 'rule', description: 'Rosewood', category: 'Dining out', ruleId: 'r1' })
    const ignored = createMatcher({ rules: [rule({ ignore: true, description: 'Rosewood', category: null })], history })
    expect(ignored.suggest('ROSEWOOD #22').ignore).toBe(true)
    expect(ruleKeyFor('SQ *ROSEWOOD 22')).toBe('ROSEWOOD')
  })

  it('uses the built-in directory when there is no history', () => {
    const m = createMatcher({ rules: [], history: [] })
    expect(m.suggest('TIM HORTONS #3211 ON')).toMatchObject({ source: 'directory', description: 'Tim Hortons', category: 'Dining out' })
    expect(m.suggest('ESSO 70001234')).toMatchObject({ source: 'directory', category: 'Gas/fuel' })
    expect(m.suggest('ENBRIDGE GAS DISTRIBUTION')).toMatchObject({ category: 'Heat/gas' })
    expect(m.suggest('FIDO SELF-SERVE 4165550100')).toMatchObject({ category: 'TV/Phone/Internet' })
  })

  it('guesses from keywords as a last resort', () => {
    const m = createMatcher({ rules: [], history: [] })
    const s = m.suggest('HARBOUR GRILL AND KEBAB HOUSE')
    expect(s.source).toBe('keyword')
    expect(s.category).toBe('Dining out')
  })
})
