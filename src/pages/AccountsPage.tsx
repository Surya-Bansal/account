import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronRight, HandCoins, LayoutGrid, Plus, UserCog, UserPlus, Users } from 'lucide-react'
import { useApp } from '../lib/store/AppStore'
import { expensesBetween, expenseTotalCents, friendProfiles, groupExpenses, myExpenses } from '../lib/derive'
import { counterpartBalances, overallNetCents, pairwiseBalance, simplifiedBalance } from '../lib/scopes'
import { formatMoney } from '../lib/money'
import { cn } from '../lib/cn'
import { Avatar, AvatarStack } from '../components/Avatar'
import { Button, EmptyState, Field, PageHeader, Sheet, inputClass } from '../components/ui'
import { GroupAvatar, GroupFormSheet } from '../components/GroupFormSheet'
import { SettleUpSheet } from '../components/SettleUpSheet'

const COLLAPSED_KEY = 'accounts.collapsed.v1'

interface Collapsed {
  groups: boolean
  friends: boolean
}

function loadCollapsed(): Collapsed {
  try {
    const raw = localStorage.getItem(COLLAPSED_KEY)
    const parsed: Partial<Collapsed> | null = raw ? (JSON.parse(raw) as Partial<Collapsed>) : null
    return { groups: !!parsed?.groups, friends: !!parsed?.friends }
  } catch {
    return { groups: false, friends: false }
  }
}

/**
 * One page for everyone money is shared with: groups on top, friends below, each a list that
 * folds away, with a divider between them.
 */
export default function AccountsPage() {
  const { data, me, sharesOf, profileById, addFriend, toast } = useApp()
  const [createOpen, setCreateOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [settleOpen, setSettleOpen] = useState(false)
  const [collapsed, setCollapsed] = useState<Collapsed>(loadCollapsed)

  const groups = useMemo(() => data.groups.filter((g) => !g.archived_at).sort((a, b) => a.created_at.localeCompare(b.created_at)), [data.groups])
  const overall = useMemo(() => (me ? overallNetCents(myExpenses(data, me.id, sharesOf), sharesOf, me.id) : 0), [data, me, sharesOf])
  const counterparties = useMemo(() => (me ? counterpartBalances(data, me.id, sharesOf) : new Map<string, number>()), [data, me, sharesOf])
  const friends = useMemo(() => (me ? friendProfiles(data, me.id, sharesOf) : []), [data, me, sharesOf])
  const friendRows = useMemo(
    () =>
      friends.map((friend) => {
        const expenses = expensesBetween(data, sharesOf, me?.id ?? '', friend.id)
        const transfers = pairwiseBalance(expenses, sharesOf).transfers.filter((t) => t.from === me?.id || t.to === me?.id)
        return { friend, count: expenses.filter((e) => !e.is_payment).length, net: transfers.reduce((s, t) => s + (t.to === me?.id ? t.amount : -t.amount), 0) }
      }),
    [data, friends, me, sharesOf],
  )
  const currency = me?.default_currency ?? 'CAD'
  const groupNet = useMemo(() => (me ? groups.reduce((s, g) => s + (simplifiedBalance(groupExpenses(data, g.id), sharesOf).net.get(me.id) ?? 0), 0) : 0), [data, groups, me, sharesOf])
  if (!me) return null

  const owed = [...counterparties.entries()].filter(([, c]) => c !== 0).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
  const toggle = (key: keyof Collapsed) => {
    const next = { ...collapsed, [key]: !collapsed[key] }
    setCollapsed(next)
    try {
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next))
    } catch {
      // Remembering the fold is a nicety; the page works without it.
    }
  }
  const friendNet = friendRows.reduce((s, r) => s + r.net, 0)
  const netSummary = (cents: number) => (cents === 0 ? 'all settled up' : cents > 0 ? `you’re owed ${formatMoney(cents, currency)}` : `you owe ${formatMoney(Math.abs(cents), currency)}`)

  return (
    <>
      <PageHeader
        title="Accounts"
        subtitle="Groups and friends you share expenses with"
        actions={
          <>
            <button
              type="button"
              onClick={() => setSettleOpen(true)}
              aria-label="Settle up"
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-surface px-3 text-sm font-semibold text-gray-700 ring-1 ring-line hover:bg-gray-50"
            >
              <HandCoins size={17} /> <span className="hidden sm:inline">Settle up</span>
            </button>
            <button type="button" onClick={() => setCreateOpen(true)} aria-label="New group" className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-3 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark">
              <Plus size={18} /> <span className="hidden sm:inline">New group</span>
            </button>
          </>
        }
      />

      <section className={cn('rounded-3xl p-5 shadow-sm', overall > 0 ? 'bg-emerald-600 text-white' : overall < 0 ? 'bg-rose-600 text-white' : 'bg-surface text-gray-800 ring-1 ring-line')}>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="text-sm font-medium opacity-80">{overall > 0 ? 'You are owed' : overall < 0 ? 'You owe' : 'You’re all settled up'}</div>
            {overall !== 0 && <div className="mt-1 text-4xl font-bold tracking-tight tabular-nums">{formatMoney(Math.abs(overall), currency)} <span className="text-lg font-medium opacity-80">overall</span></div>}
          </div>
          {overall === 0 && <HandCoins size={36} className="shrink-0 text-emerald-500" />}
        </div>
        {owed.length > 0 && (
          <ul className="mt-4 space-y-1.5 text-sm">
            {owed.slice(0, 4).map(([id, cents]) => (
              <li key={id} className="flex items-center gap-2">
                <span className="font-semibold">{profileById(id)?.name ?? 'Someone'}</span>
                {profileById(id)?.archived_at && <span className="text-xs opacity-70">(removed)</span>}
                <span className="opacity-80">{cents > 0 ? 'owes you' : 'you owe'}</span>
                <span className="font-semibold tabular-nums">{formatMoney(Math.abs(cents), currency)}</span>
              </li>
            ))}
            {owed.length > 4 && <li className="opacity-80">and {owed.length - 4} more</li>}
          </ul>
        )}
      </section>

      <div className="mt-6">
        <Fold
          id="accounts-groups"
          icon={<LayoutGrid size={20} />}
          title="Groups"
          summary={groups.length ? `${groups.length} group${groups.length === 1 ? '' : 's'} · ${netSummary(groupNet)}` : 'No groups yet'}
          collapsed={collapsed.groups}
          onToggle={() => toggle('groups')}
          action={
            <button type="button" onClick={() => setCreateOpen(true)} aria-label="New group" className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl bg-surface text-gray-700 ring-1 ring-line hover:bg-gray-50">
              <Plus size={18} />
            </button>
          }
        >
          {groups.length === 0 ? (
            <EmptyState
              icon={<Users size={28} />}
              title="No groups yet"
              text="Groups keep expenses for one thing together — your home, a trip, a dinner club."
              action={
                <button type="button" onClick={() => setCreateOpen(true)} className="cursor-pointer rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark">
                  Create your first group
                </button>
              }
            />
          ) : (
            <ul className="space-y-3">
              {groups.map((g) => {
                const members = data.members.filter((m) => m.group_id === g.id).map((m) => profileById(m.profile_id)).filter((p): p is NonNullable<typeof p> => !!p)
                const expenses = groupExpenses(data, g.id)
                const myNet = simplifiedBalance(expenses, sharesOf).net.get(me.id) ?? 0
                const count = expenses.filter((e) => !e.is_payment).length
                return (
                  <li key={g.id}>
                    <Link to={`/groups/${g.id}`} className="flex items-center gap-4 rounded-2xl bg-surface p-4 shadow-[0_1px_2px_rgba(16,24,40,0.06)] transition-shadow hover:shadow-md">
                      <GroupAvatar group={g} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[17px] font-semibold">{g.name}</div>
                        <div className="mt-0.5 flex items-center gap-2 text-xs text-ink-soft">
                          <AvatarStack profiles={members} size="xs" max={4} />
                          <span>
                            {count} expense{count === 1 ? '' : 's'} · {formatMoney(expenseTotalCents(expenses), currency)}
                          </span>
                        </div>
                      </div>
                      <div className="shrink-0 text-right text-sm leading-5">
                        {myNet === 0 ? (
                          <span className="text-ink-soft">settled up</span>
                        ) : (
                          <div className={cn('tabular-nums', myNet > 0 ? 'text-positive' : 'text-negative')}>
                            <div>{myNet > 0 ? 'you’re owed' : 'you owe'}</div>
                            <div className="font-semibold">{formatMoney(Math.abs(myNet), currency)}</div>
                          </div>
                        )}
                      </div>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </Fold>

        {/* The splitter between the two lists. */}
        <hr aria-hidden="true" className="my-6 h-px border-0 bg-gray-300" />

        <Fold
          id="accounts-friends"
          icon={<Users size={20} />}
          title="Friends"
          summary={friends.length ? `${friends.length} friend${friends.length === 1 ? '' : 's'} · ${netSummary(friendNet)}` : 'No friends yet'}
          collapsed={collapsed.friends}
          onToggle={() => toggle('friends')}
          action={
            <button type="button" onClick={() => setAddOpen(true)} aria-label="Add friend" className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl bg-surface text-gray-700 ring-1 ring-line hover:bg-gray-50">
              <UserPlus size={18} />
            </button>
          }
        >
          {friendRows.length === 0 ? (
            <EmptyState
              icon={<Users size={28} />}
              title="No friends yet"
              text="Add the people you split things with — dinner, cab rides, gifts. They don’t need an account."
              action={
                <Button onClick={() => setAddOpen(true)}>
                  <Plus size={16} /> Add a friend
                </Button>
              }
            />
          ) : (
            <ul className="space-y-3">
              {friendRows.map(({ friend, count, net }) => (
                <li key={friend.id}>
                  <Link to={`/friends/${friend.id}`} className="flex items-center gap-4 rounded-2xl bg-surface p-4 shadow-[0_1px_2px_rgba(16,24,40,0.06)] transition-shadow hover:shadow-md">
                    <Avatar profile={friend} size="lg" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[17px] font-semibold">{friend.name}</div>
                      <div className="text-xs text-ink-soft">
                        {count} expense{count === 1 ? '' : 's'}
                        {friend.user_id && ' · can sign in'}
                      </div>
                    </div>
                    <div className="shrink-0 text-right text-sm leading-5">
                      {net === 0 ? (
                        <span className="text-ink-soft">settled up</span>
                      ) : (
                        <div className={net > 0 ? 'text-positive' : 'text-negative'}>
                          <div>{net > 0 ? 'owes you' : 'you owe'}</div>
                          <div className="font-semibold tabular-nums">{formatMoney(Math.abs(net), currency)}</div>
                        </div>
                      )}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Fold>

        <Link to="/people" className="mt-5 flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-medium text-brand-ink transition-colors hover:bg-brand/5">
          <UserCog size={16} /> Manage people and who can sign in
        </Link>
      </div>

      <GroupFormSheet open={createOpen} onClose={() => setCreateOpen(false)} />
      <AddFriendSheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onAdd={async (name) => {
          const added = await addFriend(name)
          if (added) toast(`${added.name} added as a friend`, 'success')
          return added !== null
        }}
      />
      <SettleUpSheet open={settleOpen} onClose={() => setSettleOpen(false)} />
    </>
  )
}

/** A titled list that can be folded down to its heading. The heading always shows what is inside. */
function Fold({ id, icon, title, summary, collapsed, onToggle, action, children }: { id: string; icon: ReactNode; title: string; summary: string; collapsed: boolean; onToggle: () => void; action: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="flex items-center gap-2">
        <button type="button" onClick={onToggle} aria-expanded={!collapsed} aria-controls={id} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors hover:bg-surface/70">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand-ink">{icon}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] font-bold leading-tight">{title}</span>
            <span className="block truncate text-xs text-ink-soft">{summary}</span>
          </span>
          {collapsed ? <ChevronRight size={20} className="shrink-0 text-gray-400" /> : <ChevronDown size={20} className="shrink-0 text-gray-400" />}
        </button>
        {action}
      </div>
      {!collapsed && <div id={id} className="mt-3">{children}</div>}
    </section>
  )
}

export function AddFriendSheet({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (name: string) => Promise<boolean> }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (!name.trim() || busy) return
    setBusy(true)
    try {
      // False when the backend refused it; the reason is already on screen, and the name stays.
      if (!(await onAdd(name))) return
      setName('')
      onClose()
    } catch {
      // The store already shows what went wrong; keep the sheet open so the name isn't lost.
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Add a friend" footer={<Button full size="lg" disabled={busy || !name.trim()} onClick={() => void submit()}>{busy ? 'Adding…' : 'Add friend'}</Button>}>
      <Field label="Name" hint="Just a name is enough — they don’t need to sign up for you to track what you share.">
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void submit()} className={inputClass} placeholder="e.g. Sam" maxLength={40} />
      </Field>
    </Sheet>
  )
}
