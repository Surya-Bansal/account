import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { rowsFromWorkbook } from '../src/lib/import/xlsx'
import { parseOfx } from '../src/lib/import/ofx'
import { decodeText } from '../src/lib/import/csv'

describe('Excel exports', () => {
  it('reads dates and numbers into plain strings', () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      ['Transaction Date', 'Description', 'Amount'],
      [new Date(2026, 0, 5), 'Costco', 87.43],
      ['2026-01-06', 'Uber', -23.45],
    ])
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, sheet, 'Transactions')
    const data = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
    expect(rowsFromWorkbook(data)).toEqual([
      ['Transaction Date', 'Description', 'Amount'],
      ['2026-01-05', 'Costco', '87.43'],
      ['2026-01-06', 'Uber', '-23.45'],
    ])
  })
})

describe('OFX / QBO', () => {
  it('reads transaction blocks', () => {
    const text = [
      'OFXHEADER:100',
      'DATA:OFXSGML',
      '<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>',
      '<STMTTRN><TRNTYPE>POS<DTPOSTED>20260313000000[-5:EST]<TRNAMT>-86.12<FITID>1<NAME>COSTCO WHOLESALE<MEMO>POS PURCHASE</STMTTRN>',
      '<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20260314<trnamt>2500.00<FITID>2<NAME>PAYROLL</STMTTRN>',
      '<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260315<TRNAMT>-4.75<FITID>3<NAME>TIM HORTONS<MEMO>TIM HORTONS</STMTTRN>',
      '</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>',
    ].join('\n')
    const txns = parseOfx(new TextEncoder().encode(text))
    expect(txns).toEqual([
      { date: '2026-03-13', description: 'COSTCO WHOLESALE - POS PURCHASE', cents: -8612, raw: expect.any(String) },
      { date: '2026-03-14', description: 'PAYROLL', cents: 250000, raw: expect.any(String) },
      { date: '2026-03-15', description: 'TIM HORTONS', cents: -475, raw: expect.any(String) },
    ])
  })
})

describe('text decoding', () => {
  it('falls back to Windows-1252 when the file is not UTF-8', async () => {
    const bytes = Uint8Array.from([0x43, 0x6f, 0x73, 0x74, 0x63, 0x6f, 0x20, 0x4d, 0xe9, 0x74, 0x72, 0x6f])
    expect(await decodeText(bytes)).toBe('Costco Métro')
    expect(await decodeText(new TextEncoder().encode('Métro'))).toBe('Métro')
  })
})
