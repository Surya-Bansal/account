import { useApp } from '../lib/store/AppStore'
import { netLabel } from '../lib/scopes'
import { formatMoney } from '../lib/money'
import { cn } from '../lib/cn'
import { Avatar } from './Avatar'

/** Everyone's position in a group or friendship, largest creditor first. */
export function MemberBalances({ net, currency = 'CAD' }: { net: Map<string, number>; currency?: string }) {
  const { profileById, me } = useApp()
  const rows = [...net.entries()].sort((a, b) => b[1] - a[1])
  return (
    <ul className="divide-y divide-line/70">
      {rows.map(([id, cents]) => {
        const p = profileById(id)
        if (!p) return null
        const label = netLabel(cents)
        return (
          <li key={id} className="flex items-center gap-3 py-2.5">
            <Avatar profile={p} size="sm" />
            <span className="min-w-0 flex-1 truncate text-[15px] font-medium">
              {p.name}
              {p.id === me?.id && <span className="ml-1 text-xs font-normal text-ink-soft">(you)</span>}
            </span>
            <span className={cn('text-[15px] tabular-nums', label.tone === 'positive' ? 'text-positive' : label.tone === 'negative' ? 'text-negative' : 'text-ink-soft')}>
              {label.text}
              {cents !== 0 && ` ${formatMoney(Math.abs(cents), currency)}`}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
