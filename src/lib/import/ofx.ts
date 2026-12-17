export interface OfxTransaction {
  date: string | null
  description: string
  /** cents; negative = money out, as OFX itself specifies */
  cents: number
  raw: string
}

const FIELD = (tag: string) => new RegExp(`<${tag}>([^<\\r\\n]*)`, 'gi')

/**
 * Reads OFX / QFX / QBO (Web Connect) files, which every Canadian bank offers.
 * Values are SGML-ish: `<TRNTYPE>DEBIT`, sometimes with a closing tag.
 */
export function parseOfx(data: ArrayBuffer | Uint8Array): OfxTransaction[] {
  const text = strip(decodeTextSync(data))
  const blocks = text.split(/<STMTTRN>/i).slice(1)
  const out: OfxTransaction[] = []
  for (const block of blocks) {
    const body = block.split(/<\/STMTTRN>/i)[0] ?? block
    const get = (tag: string) => FIELD(tag).exec(body)?.[1]?.trim() ?? ''
    const posted = get('DTPOSTED') ?? get('DTUSER')
    const date = /^(\d{4})(\d{2})(\d{2})/.exec(posted)
    const rawAmount = get('TRNAMT')
    const cents = parseOfxAmount(rawAmount)
    const name = get('NAME')
    const memo = get('MEMO')
    const description = [name, memo && memo.toUpperCase() !== name.toUpperCase() ? memo : ''].filter(Boolean).join(' - ')
    out.push({
      date: date ? `${date[1]}-${date[2]}-${date[3]}` : null,
      description,
      cents,
      raw: body.replace(/\s+/g, ' ').trim(),
    })
  }
  return out
}

function parseOfxAmount(s: string): number {
  const n = Number(s.replace(/[+,]/g, ''))
  return Number.isFinite(n) ? Math.round(n * 100) : 0
}

function strip(text: string): string {
  // Strip SGML headers such as OFXHEADER:100 so that <STMTTRN> blocks are intact.
  return text.replace(/^OFXHEADER[^\n]*\n/i, '')
}

function decodeTextSync(data: ArrayBuffer | Uint8Array): string {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}
