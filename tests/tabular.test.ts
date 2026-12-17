import { describe, expect, it } from 'vitest'
import { parseCsv, tidyRows } from '../src/lib/import/csv'
import { classifyLabel, defaultIgnoreReason, detectTableColumns, extractFromTable } from '../src/lib/import/tabular'

const OPTS = { expenseSign: 'auto', dateOrder: 'auto', today: new Date('2026-12-16T12:00:00') } as const

function run(csv: string) {
  const rows = tidyRows(parseCsv(csv))
  const cols = detectTableColumns(rows)
  return { cols, result: extractFromTable(rows, cols, OPTS) }
}
const summary = (r: ReturnType<typeof run>['result']) => r.txns.map((t) => [t.date, t.description, t.direction, t.amount])

describe('column labels', () => {
  it('classifies the header names banks use', () => {
    expect(classifyLabel('Transaction Date')).toBe('date')
    expect(classifyLabel('Posting Date')).toBe('date2')
    expect(classifyLabel('Activity Description')).toBe('description')
    expect(classifyLabel('Transaction Description')).toBe('description')
    expect(classifyLabel('Withdrawals')).toBe('debit')
    expect(classifyLabel('Debits ($)')).toBe('debit')
    expect(classifyLabel('Deposits')).toBe('credit')
    expect(classifyLabel('Payments/Credits')).toBe('credit')
    expect(classifyLabel('Amount')).toBe('amount')
    expect(classifyLabel('Transaction Amount')).toBe('amount')
    expect(classifyLabel('Balance')).toBe('balance')
    expect(classifyLabel('Cheque Number')).toBeNull()
    expect(classifyLabel('Transaction Category')).toBeNull()
  })
})

describe('bank account exports', () => {
  it('reads a CIBC-style export (withdrawals and deposits in separate columns)', () => {
    const { cols, result } = run(
      [
        'Transaction Date,Description,Withdrawals,Deposits,Balance',
        '2026-03-02,OPENING BALANCE,,,5320.10',
        '2026-03-03,COSTCO WHOLESALE #1010,87.43,,5232.67',
        '2026-03-04,PAYROLL DEPOSIT ACME INC,,2500.00,7732.67',
        '2026-03-05,INTERAC E-TRANSFER SENT J DOE,45.00,,7687.67',
        '2026-03-06,,,',
      ].join('\n'),
    )
    expect(cols.headerRow).toBe(0)
    expect([cols.date, cols.descriptions, cols.debit, cols.credit, cols.balance]).toEqual([0, [1], 2, 3, 4])
    expect(summary(result)).toEqual([
      ['2026-03-03', 'COSTCO WHOLESALE #1010', 'out', 8743],
      ['2026-03-04', 'PAYROLL DEPOSIT ACME INC', 'in', 250000],
      ['2026-03-05', 'INTERAC E-TRANSFER SENT J DOE', 'out', 4500],
    ])
    expect(result.skipped.map((s) => s.reason)).toEqual(['Summary line'])
  })

  it('finds the header below account information lines', () => {
    const { cols, result } = run(
      [
        'Scotiabank,,,',
        'Account:,Chequing ****1234,,',
        'From 01/02/2026 to 28/02/2026,,',
        ',,,',
        'Transaction Date,Transaction Description,Withdrawals,Deposits,Balance',
        '04/02/2026,TIM HORTONS #3211,4.75,,1000.25',
        '13/02/2026,DEPOSIT GOVERNMENT OF CANADA,,125.00,1125.25',
      ].join('\n'),
    )
    expect(cols.headerRow).toBe(3)
    expect(summary(result)).toEqual([
      ['2026-02-04', 'TIM HORTONS #3211', 'out', 475],
      ['2026-02-13', 'DEPOSIT GOVERNMENT OF CANADA', 'in', 12500],
    ])
    expect(result.datesUncertain).toBe(false)
  })

  it('handles files without a header row', () => {
    const { cols, result } = run(['05/01/2026,UBER *TRIP HELP.UBER.C,23.45,100.00', '05/03/2026,EMPLOYER PAYROLL DEPOSIT,-1500.00,1600.00', '15/03/2026,SHELL CANADA 4005,62.10,1537.90'].join('\n'))
    expect(cols.headerRow).toBeNull()
    expect(summary(result)).toEqual([
      ['2026-01-05', 'UBER *TRIP HELP.UBER.C', 'out', 2345],
      ['2026-03-05', 'EMPLOYER PAYROLL DEPOSIT', 'in', 150000],
      ['2026-03-15', 'SHELL CANADA 4005', 'out', 6210],
    ])
  })
})

describe('credit card exports', () => {
  it('treats charges as positive and payments as negative on a single amount column', () => {
    const { result } = run(
      [
        'Transaction Date,Posting Date,Description,Amount',
        '01/25/2026,01/26/2026,NO FRILLS #453,86.12',
        '01/28/2026,01/29/2026,PAYMENT RECEIVED - THANK YOU,-500.00',
        '01/30/2026,01/31/2026,SQ *ROSEWOOD,34.50',
      ].join('\n'),
    )
    expect(result.signConvention).toBe('positive')
    expect(result.signUncertain).toBe(false)
    expect(summary(result)).toEqual([
      ['2026-01-25', 'NO FRILLS #453', 'out', 8612],
      ['2026-01-28', 'PAYMENT RECEIVED - THANK YOU', 'in', 50000],
      ['2026-01-30', 'SQ *ROSEWOOD', 'out', 3450],
    ])
  })

  it('flags when the sign or the date order is a guess', () => {
    const { result } = run(['Date,Description,Amount', '01/05/2026,STORE A,10.00', '01/06/2026,STORE B,10.00', '01/07/2026,STORE C,10.00', '01/08/2026,STORE D,10.00'].join('\n'))
    expect(result.signConvention).toBe('positive')
    expect(result.signUncertain).toBe(false)
    expect(result.datesUncertain).toBe(true)
  })

  it('lets the caller flip the sign', () => {
    const rows = tidyRows(parseCsv('Date,Description,Amount\n13/01/2026,STORE A,10.00\n14/01/2026,REFUND STORE,-4.00'))
    const cols = detectTableColumns(rows)
    const flipped = extractFromTable(rows, cols, { ...OPTS, expenseSign: 'negative' })
    expect(summary(flipped)).toEqual([
      ['2026-01-13', 'STORE A', 'in', 1000],
      ['2026-01-14', 'REFUND STORE', 'out', 400],
    ])
  })
})

describe('lines that are not expenses', () => {
  it('recognises card payments, transfers and fees', () => {
    expect(defaultIgnoreReason('PAYMENT RECEIVED - THANK YOU')).toBe('Card payment')
    expect(defaultIgnoreReason('PREAUTHORIZED PAYMENT PC FINANCIAL MASTERCARD')).toBe('Card / credit payment')
    expect(defaultIgnoreReason('VISA PAYMENT END 0000')).toBe('Card / credit payment')
    expect(defaultIgnoreReason('TRANSFER TO SAVINGS')).toBe('Transfer between accounts')
    expect(defaultIgnoreReason('MONTHLY ACCOUNT FEE')).toBe('Bank fee or interest')
    expect(defaultIgnoreReason('INTERAC E-TRANSFER SENT J DOE')).toBeNull()
    expect(defaultIgnoreReason('ENBRIDGE GAS BILL PREAUTHORIZED DEBIT')).toBeNull()
  })
})
