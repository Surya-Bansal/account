const formatters = new Map<string, Intl.NumberFormat>()

function formatter(currency: string, fractionDigits: number): Intl.NumberFormat {
  const key = `${currency}:${fractionDigits}`
  let f = formatters.get(key)
  if (!f) {
    f = new Intl.NumberFormat('en-CA', {
      style: 'currency',
      currency: currency.toUpperCase(),
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    })
    formatters.set(key, f)
  }
  return f
}

export const DEFAULT_CURRENCY = 'CAD'

/** Dollars to integer cents, avoiding classic float artefacts such as 0.1 * 3. */
export function toCents(dollars: number): number {
  return Math.round((dollars + Number.EPSILON) * 100)
}

export function fromCents(cents: number): number {
  return Math.round(cents) / 100
}

export function formatMoney(cents: number, currency = DEFAULT_CURRENCY, opts: { signed?: boolean } = {}): string {
  const rounded = Math.round(cents)
  const body = formatter(currency, 2).format(Math.abs(rounded) / 100)
  if (rounded < 0) return `-${body}`
  if (opts.signed && rounded > 0) return `+${body}`
  return body
}

/** Compact form for charts and totals: $1.2k, $850. */
export function formatMoneyCompact(cents: number, currency = DEFAULT_CURRENCY): string {
  const abs = Math.abs(cents) / 100
  if (abs >= 100_000) return `${currency === DEFAULT_CURRENCY ? '' : `${currency} `}$${Math.round(abs / 1000)}k`
  if (abs >= 10_000) return `${currency === DEFAULT_CURRENCY ? '' : `${currency} `}$${(abs / 1000).toFixed(1)}k`
  return formatMoney(cents, currency).replace('.00', '')
}

/**
 * Parses what a person types into a money field ("1,234.56", "$12", "12.5", "-3.00").
 * Returns signed cents, or null when the text is not a plain amount.
 */
export function parseMoneyInput(input: string): number | null {
  const s = input.trim().replace(/\s+/g, '').replace(/^[+$]+|[+$]+$/g, '')
  if (!s || !/^-?\d[\d,]*(\.\d*)?$/.test(s)) return null
  const negative = s.startsWith('-')
  const plain = s.replace(/^-/, '').replace(/,/g, '')
  if (plain === '' || plain === '.') return null
  const value = Number(plain)
  if (!Number.isFinite(value)) return null
  const cents = Math.round(value * 100)
  return negative ? -cents : cents
}

/** Splits a total in cents equally, handing any leftover cents to the first participants. */
export function splitEvenly(totalCents: number, parts: number): number[] {
  if (parts <= 0) return []
  const base = Math.floor(totalCents / parts)
  const remainder = totalCents - base * parts
  return Array.from({ length: parts }, (_, i) => base + (i < remainder ? 1 : 0))
}
