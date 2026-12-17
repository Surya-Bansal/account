// The legacy build also runs on older iPhones/iPads, and under Node for the tests.
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { TextItem } from 'pdfjs-dist/types/src/display/api'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import type { PdfCell, PdfTextLine } from './pdfLines'

if (typeof window !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl
}

interface Placed {
  text: string
  x: number
  y: number
  /** Advance width in PDF user-space points. */
  w: number
  fontSize: number
}

function place(items: TextItem[]): Placed[] {
  const placed: { p: Placed; rawW: number }[] = items.map((item) => {
    const [a, b, c, d, x, y] = item.transform
    return {
      p: {
        text: item.str.replace(/\s+/g, ' ').trim(),
        x,
        y,
        w: item.width,
        fontSize: Math.min(Math.hypot(a, b), Math.hypot(c, d)) || 10,
      },
      rawW: item.width,
    }
  })

  // pdf.js reports widths in one of two scales depending on the version/transform chain.
  // Calibrate: real glyphs average 0.2–0.8 em, so a median ratio above that means the width
  // still needs to be multiplied by the font size.
  const ratios = placed
    .filter((q) => q.p.text.length > 1 && q.p.fontSize > 0)
    .map((q) => q.rawW / (q.p.text.length * q.p.fontSize))
    .sort((a, b) => a - b)
  const median = ratios.length ? ratios[Math.floor(ratios.length / 2)]! : 0.5
  const needsScale = median > 1.3
  for (const q of placed) {
    const natural = q.p.text.length * q.p.fontSize * 0.5
    q.p.w = needsScale ? q.rawW * q.p.fontSize : q.rawW > 0 ? q.rawW : natural
    if (q.p.w <= 0) q.p.w = natural
  }
  return placed.map((q) => q.p)
}

/** Groups positioned text items into reading-order lines (same baseline, left to right). */
export function groupIntoLines(items: TextItem[], page: number): PdfTextLine[] {
  const placed = place(items).sort((a, b) => b.y - a.y || a.x - b.x)
  const rows: Placed[][] = []
  for (const p of placed) {
    const row = rows[rows.length - 1]
    const anchor = row?.[0]
    if (row && anchor && Math.abs(anchor.y - p.y) <= Math.max(2, anchor.fontSize * 0.3)) row.push(p)
    else rows.push([p])
  }

  const lines: PdfTextLine[] = []
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x)
    const cells: PdfCell[] = []
    let text = ''
    let prev: Placed | null = null
    for (const p of row) {
      if (!p.text) continue
      if (prev) {
        const space = prev.fontSize * 0.28
        const gap = p.x - (prev.x + prev.w)
        if (gap > space * 0.35) text += gap > Math.max(space * 3.5, prev.fontSize) ? '\t' : ' '
      }
      text += p.text
      cells.push({ text: p.text, x: p.x, w: p.w })
      prev = p
    }
    if (text.trim()) lines.push({ page, y: row[0]!.y, text, cells })
  }
  return lines
}

/** Extracts every text line of a PDF with positions, ready for `linesToTxns`. */
export async function extractPdfLines(data: ArrayBuffer): Promise<PdfTextLine[]> {
  const task = pdfjsLib.getDocument({ data: new Uint8Array(data) })
  const doc = await task.promise
  try {
    const out: PdfTextLine[] = []
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p)
      const content = await page.getTextContent()
      const items = content.items.filter((i): i is TextItem => 'str' in i && typeof i.str === 'string')
      out.push(...groupIntoLines(items, p))
      page.cleanup()
    }
    return out
  } finally {
    await task.destroy()
  }
}
