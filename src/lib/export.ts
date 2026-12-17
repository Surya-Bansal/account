// "Export to Excel": every expense as a workbook with three sheets — the expenses, spending by
// month and category, and spending by month and way of paying. Built in the browser, saved nowhere.

import type { Expense, ExpenseShare, PaymentMethod } from './types'
import { monthLabel, monthKey } from './dates'
import { toCents } from './money'
import { NO_METHOD } from './overview'

export type SheetRows = Record<string, string | number | null>[]

export type SharesOf = (expenseId: string) => ExpenseShare[]

const dollars = (cents: number): number => Math.round(cents) / 100

/** One row per expense, real spending and settle-up payments alike, newest first. */
export function expenseSheet(expenses: Expense[], sharesOf: SharesOf, names: Map<string, string>, groups: Map<string, string>, methods: Map<string, string>, meId: string | null): SheetRows {
  return [...expenses]
    .filter((e) => !e.deleted_at)
    .sort((a, b) => (a.expense_date < b.expense_date ? 1 : a.expense_date > b.expense_date ? -1 : 0))
    .map((e) => {
      const shares = sharesOf(e.id)
      const mine = meId ? shares.find((s) => s.profile_id === meId) : undefined
      return {
        Date: e.expense_date,
        Description: e.description,
        Category: e.is_payment ? 'Settle-up' : e.category,
        Group: (e.group_id && groups.get(e.group_id)) || 'Friends',
        'Paid by': names.get(e.payer_profile_id) ?? 'Someone',
        Amount: dollars(toCents(e.amount)),
        Currency: e.currency,
        'Paid with': e.payment_method_id ? (methods.get(e.payment_method_id) ?? NO_METHOD) : NO_METHOD,
        'Your share': mine ? dollars(toCents(mine.owed)) : 0,
        'Split between': shares
          .map((s) => `${names.get(s.profile_id) ?? 'Someone'} $${dollars(toCents(s.owed)).toFixed(2)}`)
          .join(', '),
        Notes: e.notes,
        Source: e.source === 'manual' ? 'Entered by hand' : e.source === 'csv_import' ? 'CSV import' : 'Bank statement',
        Receipt: e.receipt_path ? 'yes' : 'no',
      }
    })
}

/** Months down the side, `columnOf` values across the top, spending in the cells. */
function monthMatrix(expenses: Expense[], columnOf: (e: Expense) => string, labels: Map<string, string>, firstHeader: string): SheetRows {
  const real = expenses.filter((e) => !e.is_payment && !e.deleted_at)
  const months = [...new Set(real.map((e) => monthKey(e.expense_date)))].sort()
  const columns = [...new Set(real.map(columnOf))].sort((a, b) => a.localeCompare(b))
  const cells = new Map<string, number>()
  for (const e of real) {
    const key = `${monthKey(e.expense_date)}|${columnOf(e)}`
    cells.set(key, (cells.get(key) ?? 0) + toCents(e.amount))
  }
  return months.map((month) => {
    const row: Record<string, string | number | null> = { [firstHeader]: monthLabel(month) }
    let total = 0
    for (const column of columns) {
      const cents = cells.get(`${month}|${column}`) ?? 0
      total += cents
      row[labels.get(column) ?? column] = cents ? dollars(cents) : null
    }
    row.Total = dollars(total)
    return row
  })
}

export function categorySheet(expenses: Expense[]): SheetRows {
  return monthMatrix(expenses, (e) => e.category || 'General', new Map(), 'Month')
}

export function methodSheet(expenses: Expense[], methods: PaymentMethod[]): SheetRows {
  return monthMatrix(expenses, (e) => e.payment_method_id ?? 'none', new Map([...methods.map((m) => [m.id, m.label] as const), ['none', NO_METHOD]]), 'Month')
}

export interface WorkbookSheet {
  name: string
  rows: SheetRows
}

/** Saves the sheets as one .xlsx file in the Downloads folder. */
export async function downloadWorkbook(sheets: WorkbookSheet[], fileName: string): Promise<void> {
  const XLSX = await import('xlsx')
  const utils = XLSX.utils
  const workbook = utils.book_new()
  for (const sheet of sheets) {
    utils.book_append_sheet(workbook, utils.json_to_sheet(sheet.rows), sheet.name.slice(0, 31))
  }
  XLSX.writeFile(workbook, fileName, { compression: true })
}

/** "accounts-expenses-2026-12-16.xlsx" */
export function exportFileName(today: string): string {
  return `accounts-expenses-${today}.xlsx`
}
