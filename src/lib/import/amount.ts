/**
 * Parses the many ways a bank prints money into signed cents.
 * Positive = charge / money out; negative = credit / money in. Handles:
 *   1,234.56  $1,234.56  (1,234.56)  -1,234.56  1,234.56-  1234.56CR  1 234,56
 */
export function parseAmountCents(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null
  if (typeof raw === 'number') return Number.isFinite(raw) ? Math.round(raw * 100) : null

  let s = String(raw).trim()
  if (!s || /^[—–-]$/.test(s)) return null
  let negative = false

  const crdr = /\s*(CR|DR)\s*$/i.exec(s)
  if (crdr) {
    if (crdr[1]!.toUpperCase() === 'CR') negative = true
    s = s.slice(0, crdr.index).trim()
  }
  if (/^\(.*\)$/.test(s)) {
    negative = true
    s = s.slice(1, -1)
  }
  if (/^[-−]/.test(s) || /[-−]$/.test(s)) negative = true
  if (/^\+/.test(s)) s = s.slice(1)

  s = s.replace(/[^0-9.,]/g, '')
  if (!s) return null

  const lastDot = s.lastIndexOf('.')
  const lastComma = s.lastIndexOf(',')
  if (lastComma > lastDot) {
    const decimals = s.length - lastComma - 1
    if (decimals === 2 && (lastDot === -1 || /^\d{1,3}(\.\d{3})+,\d{2}$/.test(s))) {
      s = s.replace(/\./g, '').replace(',', '.')
    } else {
      s = s.replace(/,/g, '')
    }
  } else {
    s = s.replace(/,/g, '')
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null
  const cents = Math.round(Number(s) * 100)
  return negative ? -cents : cents
}
