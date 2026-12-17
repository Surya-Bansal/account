import { decodeText, detectDelimiter, parseCsv, tidyRows } from './csv'
import { parseOfx } from './ofx'
import type { ExtractOptions, ExtractResult, TableColumns } from './tabular'
import { detectTableColumns, extractFromTable } from './tabular'
import type { PdfLayout, PdfTextLine } from './pdfLines'
import { linesToTxns } from './pdfLines'

export type StatementKind = 'csv' | 'xlsx' | 'pdf' | 'ofx'

export interface StatementSource {
  kind: StatementKind
  fileName: string
  size: number
  bank: string | null
  /** For CSV / Excel / OFX: the grid and the detected columns. */
  rows?: string[][]
  columns?: TableColumns
  /** For PDF: positioned text lines. */
  lines?: PdfTextLine[]
  /** The first lines of text, shown in the wizard so the user can see what was read. */
  preview: string[]
  warnings: string[]
}

export interface StatementExtract extends ExtractResult {
  layout: PdfLayout | null
}

const BANK_PATTERNS: [RegExp, string][] = [
  [/scotia/i, 'Scotiabank'],
  [/\bbmo\b|bank of montreal/i, 'BMO'],
  [/cibc|canadian imperial/i, 'CIBC'],
  [/pc ?financial|pc ?optimum|president'?s choice|pc ?money/i, 'PC Financial'],
  [/rbc|royal bank/i, 'RBC'],
  [/\btd\b|toronto-?dominion|canada trust/i, 'TD'],
  [/tangerine/i, 'Tangerine'],
  [/simplii/i, 'Simplii Financial'],
  [/amex|american express/i, 'Amex'],
  [/desjardins/i, 'Desjardins'],
  [/national bank|banque nationale/i, 'National Bank'],
  [/hsbc/i, 'HSBC'],
  [/eq bank/i, 'EQ Bank'],
  [/wealthsimple/i, 'Wealthsimple'],
  [/capital one/i, 'Capital One'],
  [/mbna/i, 'MBNA'],
]

export function guessBank(text: string): string | null {
  for (const [re, name] of BANK_PATTERNS) if (re.test(text)) return name
  return null
}

function extensionOf(name: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(name)
  return m ? m[1]!.toLowerCase() : ''
}

/** Reads any supported statement into an intermediate form; parsing options are applied later. */
export async function readStatementFile(file: File): Promise<StatementSource> {
  const ext = extensionOf(file.name)
  const fileName = file.name
  const size = file.size
  const warnings: string[] = []

  if (ext === 'pdf') {
    // Loaded on demand so pdf.js (~1 MB) never lands in the first page load.
    const { extractPdfLines } = await import('./pdf')
    const lines = await extractPdfLines(await file.arrayBuffer())
    const preview = lines.slice(0, 12).map((l) => l.text)
    if (lines.length === 0) {
      warnings.push('No text could be read from this PDF. It may be a scanned image — export it from your bank as text-based PDF, CSV or Excel instead.')
    }
    return { kind: 'pdf', fileName, size, bank: guessBank(preview.join('\n')), lines, preview, warnings }
  }

  if (ext === 'ofx' || ext === 'qbo' || ext === 'qfx') {
    const txns = parseOfx(await file.arrayBuffer())
    const rows = [
      ['Transaction Date', 'Description', 'Amount'],
      ...txns.map((t) => [t.date ?? '', t.description, (t.cents / 100).toFixed(2)]),
    ]
    return {
      kind: 'ofx',
      fileName,
      size,
      bank: guessBank(txns.slice(0, 40).map((t) => t.raw).join('\n') + ' ' + fileName),
      rows,
      columns: detectTableColumns(rows),
      preview: rows.slice(0, 12).map((r) => r.join('  |  ')),
      warnings,
    }
  }

  if (ext === 'xlsx' || ext === 'xls' || ext === 'xlsm' || ext === 'xlsb') {
    const { rowsFromWorkbook } = await import('./xlsx')
    const grid = rowsFromWorkbook(await file.arrayBuffer())
    const rows = tidyRows(grid)
    return {
      kind: 'xlsx',
      fileName,
      size,
      bank: guessBank(rows.slice(0, 12).flat().join(' ') + ' ' + fileName),
      rows,
      columns: detectTableColumns(rows),
      preview: rows.slice(0, 12).map((r) => r.join('  |  ')),
      warnings,
    }
  }

  const text = await decodeText(await file.arrayBuffer())
  const rows = tidyRows(parseCsv(text, detectDelimiter(text)))
  if (rows.length === 0) warnings.push('The file is empty.')
  return {
    kind: 'csv',
    fileName,
    size,
    bank: guessBank(rows.slice(0, 12).flat().join(' ') + ' ' + fileName),
    rows,
    columns: detectTableColumns(rows),
    preview: rows.slice(0, 12).map((r) => r.join('  |  ')),
    warnings,
  }
}

/** Applies the user's parsing choices (sign convention, date order) to a statement. */
export function extractStatement(source: StatementSource, opts: ExtractOptions): StatementExtract {
  if (source.kind === 'pdf') {
    const r = linesToTxns(source.lines ?? [], opts)
    return { ...r, layout: r.layout }
  }
  const rows = source.rows ?? []
  const columns = source.columns ?? detectTableColumns(rows)
  const sign: ExtractOptions['expenseSign'] = source.kind === 'ofx' && opts.expenseSign === 'auto' ? 'negative' : opts.expenseSign
  const r = extractFromTable(rows, columns, { ...opts, expenseSign: sign })
  return { ...r, layout: null }
}

/** A readable description of the columns that were detected, for the wizard. */
export function describeColumns(source: StatementSource): string {
  if (source.kind === 'pdf') return 'PDF text'
  const cols = source.columns
  if (!cols) return 'unknown'
  const rows = source.rows ?? []
  const name = (i: number | null) => (i === null || cols.headerRow === null ? '—' : (rows[cols.headerRow]?.[i] ?? '').trim() || `column ${i + 1}`)
  const parts = [`date: ${name(cols.date)}`, `description: ${cols.descriptions.map((i) => name(i)).join(' + ') || '—'}`]
  if (cols.debit !== null || cols.credit !== null) parts.push(`out: ${name(cols.debit)}`, `in: ${name(cols.credit)}`)
  else parts.push(`amount: ${name(cols.amount)}`)
  return parts.join(', ')
}
