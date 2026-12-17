/** Decodes a file to text: UTF-8 first, falling back to Windows-1252 (common for bank exports). */
export async function decodeText(data: ArrayBuffer | Uint8Array): Promise<string> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

export type Delimiter = ',' | ';' | '\t' | '|'

/** Picks the separator from the first few lines, counting only outside quoted sections. */
export function detectDelimiter(text: string): Delimiter {
  const lines = text.split(/\r?\n/).slice(0, 8)
  const candidates: Delimiter[] = [',', ';', '\t', '|']
  let best: Delimiter = ','
  let bestCount = 0
  for (const d of candidates) {
    let count = 0
    for (const line of lines) {
      let inQuotes = false
      for (let i = 0; i < line.length; i++) {
        const c = line[i]!
        if (c === '"') inQuotes = !inQuotes
        else if (c === d && !inQuotes) count++
      }
    }
    if (count > bestCount) {
      best = d
      bestCount = count
    }
  }
  return best
}

/** RFC 4180 CSV parser: quoted fields, escaped quotes, embedded newlines and delimiters. */
export function parseCsv(text: string, delimiter: string = ','): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  const endRow = () => {
    row.push(field)
    rows.push(row)
    row = []
    field = ''
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += c
      }
    } else if (c === '"' && field === '') {
      inQuotes = true
    } else if (c === delimiter) {
      row.push(field)
      field = ''
    } else if (c === '\n') {
      endRow()
    } else if (c === '\r') {
      if (text[i + 1] !== '\n') endRow()
    } else {
      field += c
    }
  }
  if (field !== '' || row.length > 0) endRow()

  const cleaned = rows.map((r) => r.map((cell) => cell.trim()))
  while (cleaned.length > 0 && cleaned[cleaned.length - 1]!.every((cell) => cell === '')) cleaned.pop()
  return cleaned
}

/** Trailing empty columns and fully empty rows are dropped so they don't confuse detection. */
export function tidyRows(rows: string[][]): string[][] {
  const filtered = rows.filter((r) => r.some((cell) => cell !== ''))
  const width = filtered.reduce((w, r) => Math.max(w, r.length), 0)
  return filtered.map((r) => {
    const copy = r.slice(0, width)
    while (copy.length > 0 && copy[copy.length - 1] === '') copy.pop()
    return copy
  })
}
