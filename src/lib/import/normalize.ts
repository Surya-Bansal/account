/**
 * Turns a raw bank descriptor such as "SQ *ROSEWOOD KITCHEN  TORONTO ON" into comparable
 * tokens and a short merchant key ("ROSEWOOD").
 */
export interface NormalizedDescriptor {
  tokens: string[]
  /** First meaningful token — the merchant key. */
  key: string
  /** First two meaningful tokens joined, for merchants with two-word names. */
  key2: string
  /** Every meaningful token joined, used for fuzzy comparison. */
  full: string
  /** A tidy, title-cased version of the leading tokens, used when nothing matches. */
  display: string
}

const NOISE = new Set(
  (
    'SQ CDN CA ON QC BC AB MB SK NS NB NL PE YT NT NU POS PURCHASE PUR INTL INTL TST TEST ONLINE ONL WEB INTERNET ' +
    'BY VIA PAYPAL PP CARD CREDIT DEBIT CHK CHEQUE ACCT ACCOUNT PAYMT PMT PAYMENT AUTOPAY PREAUTH PREAUTHORIZED PREAUTH ' +
    'RECURRING INTERAC ETRANSFER ETRANSFER PAY DD DIRECT DEPOSIT WITHDRAWAL WD X COM WWW HTTP HTTPS CORP INC LTD LLC ' +
    'CO CANADA 24HR 24H KEY TAGGED SETL SETTLEMENT TXN TRANS TRANSACTION DATE REF RECUR PAY EU MC VISA MASTERCARD ' +
    'AMEX EXPRESS IN OUT STORE SHOP CENTRE CENTER BRANCH'
  )
    .split(' ')
    .filter(Boolean),
)

/** Two-letter codes that are real brand names and must survive the "drop short tokens" rule. */
const SHORT_BRANDS = new Set(['WM', 'AW', 'RCSS', 'SDM', 'CTC', 'TTC', 'BK'])

/** Multi-word brands are collapsed to one token before the key is taken. */
const BRAND_COLLAPSE: [RegExp, string][] = [
  [/\bWM\s+SUPERCENT(?:ER|RE)\b/g, 'WALMART'],
  [/\bWAL-?MART\s+SUPERCENT(?:ER|RE)\b/g, 'WALMART'],
  [/\bWAL-?MART\b/g, 'WALMART'],
  [/\bNO\s+FRILLS?\b/g, 'NOFRILLS'],
  [/\bFOOD\s+BASICS?\b/g, 'FOODBASICS'],
  [/\bFRESH\s?CO\b/g, 'FRESHCO'],
  [/\bREAL\s+CANADIAN\s+SUPERSTORE\b/g, 'REALCANADIANSUPERSTORE'],
  [/\bCANADIAN\s+TIRE\b/g, 'CANADIANTIRE'],
  [/\bTIM\s+HORTONS?\b/g, 'TIMHORTONS'],
  [/\bUBER\s+EATS?\b/g, 'UBEREATS'],
  [/\bSKIP\s?(?:THE)?\s*DISHES\b/g, 'SKIPTHEDISHES'],
  [/\bHOME\s+DEPOT\b/g, 'HOMEDEPOT'],
  [/\bBULK\s+BARN\b/g, 'BULKBARN'],
  [/\bSHOPPERS\s+DRUG\s+MART\b/g, 'SHOPPERSDRUGMART'],
  [/\bDRUG\s+MART\b/g, 'DRUGMART'],
  [/\bPETRO-?\s?CANADA\b/g, 'PETROCANADA'],
  [/\bSHELL\s+CANADA\b/g, 'SHELL'],
  [/\bGO\s+TRANSIT\b/g, 'GOTRANSIT'],
  [/\bVIA\s+RAIL\b/g, 'VIARAIL'],
  [/\bAIR\s+CANADA\b/g, 'AIRCANADA'],
  [/\bT\s*&\s*T\b/g, 'TANDT'],
  [/\bA\s*&\s*W\b/g, 'AW'],
  [/\bMARY\s+BROWNS?\b/g, 'MARYBROWNS'],
  [/\bTACO\s+BELL\b/g, 'TACOBELL'],
  [/\bBURGER\s+KING\b/g, 'BURGERKING'],
  [/\bPIZZA\s+(PIZZA|HUT)\b/g, 'PIZZA$1'],
  [/\bLITTLE\s+CAESARS?\b/g, 'LITTLECAESARS'],
  [/\bBOSTON\s+PIZZA\b/g, 'BOSTONPIZZA'],
  [/\bSWISS\s+CHALET\b/g, 'SWISSCHALET'],
  [/\bHYDRO\s+ONE\b/g, 'HYDROONE'],
  [/\bTORONTO\s+HYDRO\b/g, 'TORONTOHYDRO'],
  [/\bHYDRO\s+QU[ÉE]BEC\b/g, 'HYDROQUEBEC'],
  [/\bFORTIS\s?BC\b/g, 'FORTISBC'],
  [/\bUNION\s+GAS\b/g, 'UNIONGAS'],
  [/\bLONDON\s+DRUGS\b/g, 'LONDONDRUGS'],
  [/\bJEAN\s+COUTU\b/g, 'JEANCOUTU'],
  [/\bVIRGIN\s+(?:PLUS|MOBILE)\b/g, 'VIRGINPLUS'],
  [/\bFREEDOM\s+MOBILE\b/g, 'FREEDOMMOBILE'],
  [/\bPUBLIC\s+MOBILE\b/g, 'PUBLICMOBILE'],
  [/\bGIANT\s+TIGER\b/g, 'GIANTTIGER'],
  [/\bDOLLAR\s+(?:TREE|STORE|RAMA)\b/g, 'DOLLAR$1'],
  [/\bHOME\s+SENSE\b/g, 'HOMESENSE'],
  [/\bFARM\s+BOY\b/g, 'FARMBOY'],
  [/\bAIR\s+BNB\b/g, 'AIRBNB'],
  [/\b7-?ELEVEN\b/g, '7ELEVEN'],
  [/\bCOSTCO\s+(?:GAS|WHOLESALE)\b/g, 'COSTCO'],
]

export function upperClean(raw: string): string {
  let s = raw.toUpperCase().replace(/[’']/g, '').replace(/&/g, ' AND ')
  for (const [re, rep] of BRAND_COLLAPSE) s = s.replace(re, rep)
  return s
}

export function normalizeDescriptor(raw: string): NormalizedDescriptor {
  const upper = upperClean(raw)
  const all = upper.split(/[^A-Z0-9]+/).filter(Boolean)
  const tokens: string[] = []
  for (const t of all) {
    if (/^\d+$/.test(t)) continue
    if ((t.length <= 2 && !SHORT_BRANDS.has(t)) || NOISE.has(t)) continue
    tokens.push(t)
  }
  const key = tokens[0] ?? ''
  const key2 = tokens.length >= 2 ? tokens[0]! + tokens[1]! : key
  const full = tokens.join('')
  return { tokens, key, key2, full, display: titleCase(tokens.slice(0, 3).join(' ')) }
}

/** "NOFRILLS" → "Nofrills", "COSTCO WHOLESALE" → "Costco Wholesale". */
export function titleCase(s: string): string {
  return s
    .toLowerCase()
    .split(/\s+/)
    .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1) : ''))
    .join(' ')
}

/** Dice coefficient over character bigrams: 1 = identical, 0 = nothing in common. Case-insensitive. */
export function diceSimilarity(a: string, b: string): number {
  const x = a.toUpperCase().replace(/[^A-Z0-9]/g, '')
  const y = b.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (!x || !y) return 0
  if (x === y) return 1
  if (x.length < 2 || y.length < 2) return 0
  const counts = new Map<string, number>()
  for (let i = 0; i < x.length - 1; i++) {
    const g = x.slice(i, i + 2)
    counts.set(g, (counts.get(g) ?? 0) + 1)
  }
  let overlap = 0
  for (let i = 0; i < y.length - 1; i++) {
    const g = y.slice(i, i + 2)
    const n = counts.get(g) ?? 0
    if (n > 0) {
      overlap++
      counts.set(g, n - 1)
    }
  }
  return (2 * overlap) / (x.length - 1 + (y.length - 1))
}
