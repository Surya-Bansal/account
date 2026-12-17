import { describe, expect, it } from 'vitest'
import { parseCsv } from '../src/lib/import/csv'
import { buildExportShares, guessProfileForColumn, parseExpenseExport, paymentDescription } from '../src/lib/import/expenseExport'
import { BalanceGraph } from '../src/lib/balance'
import { fingerprint } from '../src/lib/import/fingerprint'
import type { MerchantRule, Profile } from '../src/lib/types'
import { createMatcher, ruleKeyFor } from '../src/lib/import/match'
import { lookupDirectory } from '../src/lib/import/directory'
import { diceSimilarity, normalizeDescriptor } from '../src/lib/import/normalize'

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
