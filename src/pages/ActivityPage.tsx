import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Activity as ActivityIcon, ChevronDown } from 'lucide-react'
import { useApp } from '../lib/store/AppStore'
import type { Activity } from '../lib/types'
import { formatMoney, toCents } from '../lib/money'
import { dayKey, formatDate, relativeTime } from '../lib/dates'
import { backupWhen } from '../lib/backup'
import { Avatar } from '../components/Avatar'
import { Pill } from '../components/Money'
import { EmptyState, PageHeader } from '../components/ui'
import { cn } from '../lib/cn'

type Detail = Record<string, unknown>

const str = (v: unknown): string => (typeof v === 'string' ? v : '')

/** The activity feed: everything that changed, newest first, filtered by group or friends. */
export default function ActivityPage() {
  const { data } = useApp()
  const [filter, setFilter] = useState('all')
  const groups = useMemo(() => data.groups.filter((g) => !g.archived_at), [data.groups])

  const items = useMemo(
    () =>
      data.activity
        .filter((a) => (filter === 'all' ? true : filter === 'friends' ? !a.group_id : a.group_id === filter))
        .filter((a) => !a.group_id || data.groups.some((g) => g.id === a.group_id))
        .slice(0, 300),
    [data.activity, data.groups, filter],
  )

  const blocks = useMemo(() => {
    const out: { key: string; label: string; items: Activity[] }[] = []
    for (const a of items) {
      const key = dayKey(a.created_at)
      const last = out[out.length - 1]
      if (last && last.key === key) last.items.push(a)
      else out.push({ key, label: dayLabel(key), items: [a] })
    }
    return out
  }, [items])

  return (
    <>
      <PageHeader title="Activity" subtitle={`${items.length} update${items.length === 1 ? '' : 's'}`} />

      <div className="scroll-thin -mx-4 mb-3 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <Chip on={filter === 'all'} onClick={() => setFilter('all')}>
          All
        </Chip>
        <Chip on={filter === 'friends'} onClick={() => setFilter('friends')}>
          Friends
        </Chip>
        {groups.map((g) => (
          <Chip key={g.id} on={filter === g.id} onClick={() => setFilter(g.id)}>
            {g.emoji ? `${g.emoji} ` : ''}
            {g.name}
          </Chip>
        ))}
      </div>

      {blocks.length === 0 ? (
        <EmptyState icon={<ActivityIcon size={28} />} title="Nothing here yet" text="Expenses you add, edit or delete — and imports — show up here." />
      ) : (
        <div className="space-y-4">
          {blocks.map((block) => (
            <section key={block.key}>
              <h3 className="mb-1.5 px-1 text-sm font-semibold text-ink-soft">{block.label}</h3>
              <div className="divide-y divide-line/70 overflow-hidden rounded-2xl bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
                {block.items.map((a) => (
                  <ActivityRow key={a.id} activity={a} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  )
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'shrink-0 cursor-pointer whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium ring-1 transition-colors',
        on ? 'bg-gray-900 text-surface ring-gray-900' : 'bg-surface text-gray-600 ring-line hover:bg-gray-50',
      )}
    >
      {children}
    </button>
  )
}

function dayLabel(key: string): string {
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  const toKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  if (key === toKey(today)) return 'Today'
  if (key === toKey(yesterday)) return 'Yesterday'
  return formatDate(key, 'weekday')
}

function ActivityRow({ activity: a }: { activity: Activity }) {
  const { data, profileById } = useApp()
  const [open, setOpen] = useState(false)
  const actor = profileById(a.actor_profile_id)
  const d = (a.detail ?? {}) as Detail
  const group = a.group_id ? data.groups.find((g) => g.id === a.group_id) : undefined
  const expense = a.expense_id ? data.expenses.find((e) => e.id === a.expense_id && !e.deleted_at) : undefined
  const name = (id: unknown) => {
    const p = profileById(typeof id === 'string' ? id : null)
    return p ? p.name : 'someone'
  }
  const bold = (s: string) => <span className="font-semibold text-gray-900">{s}</span>
  const money = typeof d.amount === 'number' ? formatMoney(toCents(d.amount), str(d.currency) || 'CAD') : null
  const changes = Array.isArray(d.changes) ? (d.changes as string[]) : []

  let text: ReactNode
  switch (a.kind) {
    case 'expense_added':
    case 'payment_added':
      text = (
        <>
          {a.kind === 'payment_added' && typeof d.from === 'string' ? (
            <>
              {bold(name(d.from))} paid {bold(name(d.to))}
            </>
          ) : (
            <>
              {bold(actor?.name ?? 'Someone')} added {bold(`“${str(d.description)}”`)}
            </>
          )}
          {money && <span className="text-gray-600"> {money}</span>}
        </>
      )
      break
    case 'expense_edited':
    case 'payment_edited':
      text = (
        <>
          {bold(actor?.name ?? 'Someone')} edited {bold(`“${str(d.description)}”`)}
          {changes.length > 0 && (
            <button type="button" onClick={(e) => { e.preventDefault(); setOpen((o) => !o) }} className="ml-1 inline-flex cursor-pointer items-center gap-0.5 text-brand-ink hover:underline">
              {changes.length} change{changes.length === 1 ? '' : 's'} <ChevronDown size={14} className={cn('transition-transform', open && 'rotate-180')} />
            </button>
          )}
        </>
      )
      break
    case 'expense_deleted':
    case 'payment_deleted':
      text = (
        <>
          {bold(actor?.name ?? 'Someone')} deleted <span className="text-gray-500 line-through">{str(d.description) || 'an expense'}</span>
        </>
      )
      break
    case 'group_created':
      text = (
        <>
          {bold(actor?.name ?? 'Someone')} created the group {bold(str(d.name))}
        </>
      )
      break
    case 'group_edited':
      text = (
        <>
          {bold(actor?.name ?? 'Someone')} edited the group {bold(str(d.name))}
        </>
      )
      break
    case 'member_added':
      text = (
        <>
          {bold(actor?.name ?? 'Someone')} added {bold(profileById(a.target_profile_id)?.name ?? 'someone')} to {str(d.group)}
        </>
      )
      break
    case 'member_removed':
      text =
        a.target_profile_id && a.target_profile_id === a.actor_profile_id ? (
          <>{bold(actor?.name ?? 'Someone')} left {str(d.group)}</>
        ) : (
          <>
            {bold(actor?.name ?? 'Someone')} removed {bold(profileById(a.target_profile_id)?.name ?? 'someone')} from {str(d.group)}
          </>
        )
      break
    case 'friend_added':
      text = (
        <>
          {bold(actor?.name ?? 'Someone')} added {bold(str(d.name))} as a friend
        </>
      )
      break
    case 'person_invited':
    case 'person_uninvited':
    case 'person_removed':
    case 'person_restored': {
      // The person's own profile is preferred, so a later rename reads right; the name as it was
      // covers someone whose profile is gone.
      const who = bold((profileById(a.target_profile_id)?.name ?? str(d.name)) || 'someone')
      text =
        a.kind === 'person_invited' ? (
          <>
            {bold(actor?.name ?? 'Someone')} invited {who} to sign in
          </>
        ) : a.kind === 'person_uninvited' ? (
          <>
            {bold(actor?.name ?? 'Someone')} took back {who}’s invitation
          </>
        ) : a.kind === 'person_removed' ? (
          <>
            {bold(actor?.name ?? 'Someone')} removed {who} from the household
          </>
        ) : (
          <>
            {bold(actor?.name ?? 'Someone')} added {who} back
          </>
        )
      break
    }
    case 'backup_created':
      text = (
        <>
          {bold(actor?.name ?? 'Someone')} saved a backup
        </>
      )
      break
    case 'backup_restored': {
      const when = typeof d.taken_at === 'string' ? backupWhen(d.taken_at) : 'an unknown date'
      text = (
        <>
          {bold(actor?.name ?? 'Someone')} put the backup from {bold(when)} back
        </>
      )
      break
    }
    case 'import_completed':
      text = (
        <>
          {bold(actor?.name ?? 'Someone')} imported {bold(String(d.imported ?? 0))} expense{Number(d.imported) === 1 ? '' : 's'} from {bold(str(d.file_name))}
        </>
      )
      break
    default:
      text = <span className="text-ink-soft">Something changed</span>
  }

  const body = (
    <div className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-gray-50">
      {actor ? <Avatar profile={actor} size="sm" /> : <span className="h-8 w-8 shrink-0 rounded-full bg-gray-200" />}
      <div className="min-w-0 flex-1 text-sm leading-5 text-gray-600">
        <div className="break-words">{text}</div>
        {open && changes.length > 0 && (
          <ul className="mt-1.5 space-y-0.5 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600">
            {changes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        )}
        <div className="mt-0.5 flex items-center gap-2 text-xs text-ink-soft">
          <span>{relativeTime(a.created_at)}</span>
          {group && <Pill tone="violet">{group.name}</Pill>}
        </div>
      </div>
    </div>
  )

  return expense ? <Link to={`/expenses/${expense.id}`}>{body}</Link> : body
}
