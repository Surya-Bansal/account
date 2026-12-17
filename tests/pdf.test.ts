import { describe, expect, it } from 'vitest'
import { extractPdfLines } from '../src/lib/import/pdf'
import { linesToTxns } from '../src/lib/import/pdfLines'
import { line, makePdf, plain } from './helpers'

const OPTS = { expenseSign: 'auto', dateOrder: 'auto', today: new Date('2026-12-16T12:00:00') } as const
const summary = (r: ReturnType<typeof linesToTxns>) => r.txns.map((t) => [t.date, t.description, t.direction, t.amount])

describe('pdf text extraction', () => {
  it('groups runs into lines by baseline, left to right, with tabs at column gaps', async () => {
    const pdf = makePdf([
      [
        { x: 72, y: 650, text: 'Date' },
        { x: 120, y: 650, text: 'Description' },
        { x: 480, y: 650, text: 'Withdrawals' },
        { x: 72, y: 620, text: 'Jan 05' },
        { x: 120, y: 620, text: 'TIM HORTONS #3211' },
        { x: 490, y: 620, text: '4.75' },
      ],
    ])
    const lines = await extractPdfLines(pdf)
    expect(lines).toHaveLength(2)
    expect(lines[0]!.text.replace(/\s+/g, ' ')).toBe('Date Description Withdrawals')
    expect(lines[0]!.cells.map((c) => c.text)).toEqual(['Date', 'Description', 'Withdrawals'])
    // x positions survive, and widths are in user-space points (Helvetica ~0.5 em at 9pt).
    expect(lines[0]!.cells[0]!.x).toBe(72)
    expect(lines[0]!.cells[2]!.w).toBeGreaterThan(30)
    expect(lines[0]!.cells[2]!.w).toBeLessThan(70)
    expect(lines[1]!.text).toContain('\t')
  })
})

describe('card statement: transaction date, posting date, description, amount', () => {
  it('extracts a real PDF end to end', async () => {
    const runs = [
      { x: 72, y: 740, text: "President's Choice Bank Mastercard" },
      { x: 72, y: 728, text: 'Statement period: Nov. 4, 2026 - Dec. 3, 2026' },
      { x: 72, y: 650, text: 'Trans Date' },
      { x: 140, y: 650, text: 'Post Date' },
      { x: 220, y: 650, text: 'Description' },
      { x: 500, y: 650, text: 'Amount' },
      { x: 72, y: 620, text: 'Nov 05' },
      { x: 140, y: 620, text: 'Nov 06' },
      { x: 220, y: 620, text: 'NOFRILLS #0453' },
      { x: 510, y: 620, text: '86.12' },
      { x: 72, y: 608, text: 'Nov 07' },
      { x: 140, y: 608, text: 'Nov 08' },
      { x: 220, y: 608, text: 'PAYMENT RECEIVED - THANK YOU' },
      { x: 510, y: 608, text: '-500.00' },
      { x: 72, y: 596, text: 'Nov 07' },
      { x: 140, y: 596, text: 'Nov 08' },
      { x: 220, y: 596, text: 'SQ *ROSEWOOD INDIA' },
      { x: 510, y: 596, text: '34.50' },
      { x: 220, y: 584, text: 'FOODS TORONTO ON' },
      { x: 72, y: 560, text: 'Page 1 of 2' },
      { x: 220, y: 540, text: 'Total New Purchases' },
      { x: 510, y: 540, text: '120.62' },
    ]
    const page2 = [
      { x: 72, y: 700, text: 'Dec 01' },
      { x: 140, y: 700, text: 'Dec 02' },
      { x: 220, y: 700, text: 'TIM HORTONS #3211' },
      { x: 510, y: 700, text: '4.75' },
      { x: 220, y: 688, text: 'UBER *TRIP HELP.UBER.C' },
      { x: 510, y: 688, text: '23.45' },
    ]
    const lines = await extractPdfLines(makePdf([runs, page2]))
    const result = linesToTxns(lines, OPTS)
    expect(result.layout?.columns.map((c) => c.role)).toEqual(['amount'])
    expect(summary(result)).toEqual([
      ['2026-11-05', 'NOFRILLS #0453', 'out', 8612],
      ['2026-11-07', 'PAYMENT RECEIVED - THANK YOU', 'in', 50000],
      ['2026-11-07', 'SQ *ROSEWOOD INDIA FOODS TORONTO ON', 'out', 3450],
      ['2026-12-01', 'TIM HORTONS #3211', 'out', 475],
      ['2026-12-01', 'UBER *TRIP HELP.UBER.C', 'out', 2345],
    ])
    expect(result.signConvention).toBe('positive')
    expect(result.signUncertain).toBe(false)
  })
})

describe('bank statement: separate withdrawals / deposits / balance columns', () => {
  const lines = [
    plain(1, 740, ' Scotiabank Chequing Account'),
    line(1, 650, [['Date', 72], ['Description', 120], ['Withdrawals', 470], ['Deposits', 540], ['Balance', 590]]),
    line(1, 620, [['Jan 05', 72], ['INTERAC E-TRANSFER RECEIVED J SMITH', 120], ['250.00', 545], ['1,250.00', 592]]),
    line(1, 608, [['Jan 07', 72], ['TIM HORTONS', 120], ['4.75', 490], ['1,245.25', 592]]),
    line(1, 596, [['SHELL CANADA 4005', 120], ['62.10', 480], ['1,183.15', 592]]),
    line(1, 584, [['THORNHILL ON', 120]]),
    line(1, 560, [['Opening Balance', 120], ['1,000.00', 592]]),
  ]

  it('maps amounts to columns by position and carries the date to same-day rows', () => {
    const result = linesToTxns(lines, OPTS)
    expect(result.layout?.columns.map((c) => c.role)).toEqual(['debit', 'credit', 'balance'])
    expect(summary(result)).toEqual([
      ['2026-01-05', 'INTERAC E-TRANSFER RECEIVED J SMITH', 'in', 25000],
      ['2026-01-07', 'TIM HORTONS', 'out', 475],
      ['2026-01-07', 'SHELL CANADA 4005 THORNHILL ON', 'out', 6210],
    ])
    // The opening balance row is recognised as a totals line and dropped without noise.
    expect(result.skipped).toEqual([])
  })
})

describe('statements without usable positions', () => {
  it('reads lines where everything is one text run', () => {
    const result = linesToTxns(
      [
        plain(1, 650, 'Transaction Date  Posting Date  Activity Description  Amount'),
        plain(1, 620, 'Mar 13  Mar 14  COSTCO WHOLESALE 0123 ON  187.36'),
        plain(1, 608, 'Mar 14  Mar 16  PAYMENT RECEIVED - THANK YOU  −1,000.00'),
        plain(1, 596, 'Mar 20  Mar 21  123-4567 TORONTO ON  12.00'),
      ],
      OPTS,
    )
    expect(summary(result)).toEqual([
      ['2026-03-13', 'COSTCO WHOLESALE 0123 ON', 'out', 18736],
      ['2026-03-14', 'PAYMENT RECEIVED - THANK YOU', 'in', 100000],
      ['2026-03-20', '123-4567 TORONTO ON', 'out', 1200],
    ])
  })

  it('treats two trailing numbers as debit/credit when there is no running balance', () => {
    const result = linesToTxns(
      [
        plain(1, 650, 'Date  Description  Debits  Credits'),
        plain(1, 620, '2026-02-01  CHEQUE 0042  120.00'),
        plain(1, 608, '2026-02-03  REFUND STORE  35.00'),
        plain(1, 596, '2026-02-05  ATM WITHDRAWAL  80.00'),
        plain(1, 584, '2026-02-06  INTERAC E-TRANSFER RECEIVED  200.00'),
      ],
      OPTS,
    )
    // The glued header still tells us the column order: Debits, then Credits.
    expect(result.layout?.columns.map((c) => c.role)).toEqual(['debit', 'credit'])
    expect(summary(result)).toEqual([
      ['2026-02-01', 'CHEQUE 0042', 'out', 12000],
      ['2026-02-03', 'REFUND STORE', 'in', 3500],
      ['2026-02-05', 'ATM WITHDRAWAL', 'out', 8000],
      ['2026-02-06', 'INTERAC E-TRANSFER RECEIVED', 'in', 20000],
    ])
  })

  it('reads 12/08 and 12/11 as month-first when another date in the file proves the order', () => {
    const result = linesToTxns(
      [
        plain(1, 650, 'Transaction Date  Posting Date  Description  Amount  Balance'),
        plain(1, 620, '12/15/2026  12/16/2026  SQ *ROSEWOOD TORONTO ON  42.50  1,842.10'),
        plain(1, 608, '12/11/2026  12/12/2026  SHELL CANADA TORONTO ON  72.40  2,515.66'),
        plain(1, 596, '12/08/2026  12/09/2026  NETFLIX.COM  20.99  2,404.51'),
      ],
      OPTS,
    )
    // 12/15 can only be 15 December, so the rows that could go either way follow it.
    expect(result.dateOrder).toBe('MDY')
    expect(result.datesUncertain).toBe(false)
    expect(summary(result).map((r) => r[0])).toEqual(['2026-12-15', '2026-12-11', '2026-12-08'])
  })

  it('flags the order as unproven when every numeric date could be read either way', () => {
    const result = linesToTxns(
      [
        plain(1, 650, 'Date  Description  Amount'),
        plain(1, 620, '05/01/2026  GROCERY STORE  42.50'),
        plain(1, 608, '06/01/2026  COFFEE SHOP  4.75'),
      ],
      OPTS,
    )
    expect(result.dateOrder).toBe('auto')
    expect(result.datesUncertain).toBe(true)
  })
})
