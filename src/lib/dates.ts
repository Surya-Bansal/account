const DAY_MS = 24 * 60 * 60 * 1000

export function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** Local calendar date as YYYY-MM-DD. */
export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function todayISO(): string {
  return toISODate(new Date())
}

/** Parses YYYY-MM-DD as local midnight (not UTC, so the day never shifts with the timezone). */
export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1)
}

export function addDays(iso: string, days: number): string {
  const d = parseISODate(iso)
  d.setDate(d.getDate() + days)
  return toISODate(d)
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export function isValidISODate(iso: string | null | undefined): iso is string {
  if (!iso || !ISO_DATE.test(iso)) return false
  const d = parseISODate(iso)
  return toISODate(d) === iso
}

export function formatDate(iso: string | null | undefined, style: 'short' | 'medium' | 'long' | 'weekday' = 'medium'): string {
  if (!iso) return ''
  const d = parseISODate(iso)
  const month = d.toLocaleDateString('en-CA', { month: 'short' })
  const monthLong = d.toLocaleDateString('en-CA', { month: 'long' })
  const day = d.getDate()
  const year = d.getFullYear()
  const thisYear = new Date().getFullYear()
  switch (style) {
    case 'short':
      return `${month} ${day}`
    case 'long':
      return `${monthLong} ${day}, ${year}`
    case 'weekday':
      return d.toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric', year: thisYear === year ? undefined : 'numeric' })
    default:
      return `${month} ${day}${thisYear === year ? '' : `, ${year}`}`
  }
}

export function monthKey(iso: string): string {
  return iso.slice(0, 7)
}

export function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number)
  return new Date(y ?? 1970, (m ?? 1) - 1, 1).toLocaleDateString('en-CA', { month: 'long', year: 'numeric' })
}

export function dayKey(isoDateTime: string): string {
  return toISODate(new Date(isoDateTime))
}

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

/**
 * "just now", "5m ago", "3h ago", then by calendar day — so something from 11pm reads as
 * "yesterday" the next morning rather than "1d ago" after exactly 24 hours.
 */
export function relativeTime(isoDateTime: string, now: Date = new Date()): string {
  const date = new Date(isoDateTime)
  const t = date.getTime()
  if (Number.isNaN(t)) return ''
  const diff = now.getTime() - t
  const days = Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS)
  if (days === 0 && diff >= 0) {
    if (diff < 60_000) return 'just now'
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`
    if (diff < 28_800_000) return `${Math.floor(diff / 3_600_000)}h ago`
  }
  if (days === 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days > 1 && days < 7) return `${days}d ago`
  return formatDate(toISODate(date))
}

/** Newest first grouping helper: expenses → [[monthKey, label, items], ...] */
export function groupByMonth<T>(items: T[], dateOf: (t: T) => string): { key: string; label: string; items: T[] }[] {
  const out: { key: string; label: string; items: T[] }[] = []
  for (const item of items) {
    const key = monthKey(dateOf(item))
    const last = out[out.length - 1]
    if (last && last.key === key) last.items.push(item)
    else out.push({ key, label: monthLabel(key), items: [item] })
  }
  return out
}
