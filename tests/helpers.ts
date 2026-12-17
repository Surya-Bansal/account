import type { PdfCell, PdfTextLine } from '../src/lib/import/pdfLines'

/** A run of text placed absolutely on a PDF page (points, origin bottom-left). */
export interface TextRun {
  x: number
  y: number
  text: string
}

const escape = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')

/** Minimal PDF writer: one Helvetica font, absolute text runs. Enough to exercise pdf.js. */
export function makePdf(pages: TextRun[][]): ArrayBuffer {
  const enc = new TextEncoder()
  const fontId = 3 + 2 * pages.length
  const pageIds = pages.map((_, i) => 3 + 2 * i)
  const objs: string[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`,
  ]
  pages.forEach((runs, i) => {
    const content = ['BT', '/F1 9 Tf', ...runs.map((r) => `1 0 0 1 ${r.x} ${r.y} Tm (${escape(r.text)}) Tj`), 'ET'].join('\n')
    objs.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${4 + 2 * i} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`,
    )
    objs.push(`<< /Length ${enc.encode(content).length} >>\nstream\n${content}\nendstream`)
  })
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')

  const chunks: Uint8Array[] = [enc.encode('%PDF-1.4\n')]
  let length = chunks[0]!.length
  const offsets: number[] = []
  objs.forEach((o, i) => {
    offsets.push(length)
    const b = enc.encode(`${i + 1} 0 obj\n${o}\nendobj\n`)
    chunks.push(b)
    length += b.length
  })
  const trailer =
    `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` +
    offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') +
    `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${length}\n%%EOF\n`
  chunks.push(enc.encode(trailer))
  const total = chunks.reduce((s, c) => s + c.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const c of chunks) {
    out.set(c, offset)
    offset += c.length
  }
  return out.buffer
}

/** Builds a line the way `extractPdfLines` does, for parser tests that skip pdf.js. */
export function line(page: number, y: number, cells: [text: string, x: number, width?: number][]): PdfTextLine {
  const placed: PdfCell[] = cells.map(([text, x, w]) => ({ text, x, w: w ?? Math.max(1, text.length * 4.6) }))
  let text = ''
  placed.forEach((c, i) => {
    if (i > 0) text += c.x - (placed[i - 1]!.x + placed[i - 1]!.w) > 14 ? '\t' : ' '
    text += c.text
  })
  return { page, y, text, cells: placed }
}

export const plain = (page: number, y: number, text: string): PdfTextLine => ({ page, y, text, cells: [] })
