import { useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Archive, HandCoins, MoreHorizontal, Plus, Upload, UserPlus, Users } from 'lucide-react'
import { useApp } from '../lib/store/AppStore'
import type { Profile } from '../lib/types'
import { groupExpenses, liveProfiles } from '../lib/derive'
import { simplifiedBalance } from '../lib/scopes'
import { toCents, formatMoney, formatMoneyCompact } from '../lib/money'
import { categoryDef, isKnownCategory } from '../lib/categories'
import { groupByMonth, monthKey, monthLabel } from '../lib/dates'
import { Avatar } from '../components/Avatar'
import { CategoryIcon } from '../components/CategoryIcon'
import { ExpenseRow } from '../components/ExpenseRow'
import { GroupAvatar, GroupFormSheet } from '../components/GroupFormSheet'
import { MemberBalances } from '../components/MemberBalances'
import { SettleUpSheet } from '../components/SettleUpSheet'
import { Button, EmptyState, PageHeader, Segmented, Sheet } from '../components/ui'
import { cn } from '../lib/cn'

type Tab = 'expenses' | 'stats' | 'members'

export default function GroupDetailPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { data, me, sharesOf, profileById, archiveGroup, addMembers, removeMember, toast } = useApp()
  const [tab, setTab] = useState<Tab>('expenses')
  const [menuOpen, setMenuOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [membersOpen, setMembersOpen] = useState(false)
  const [settleOpen, setSettleOpen] = useState(false)

  const group = data.groups.find((g) => g.id === id)
  const expenses = useMemo(() => (group ? groupExpenses(data, group.id) : []), [data, group])
  const balance = useMemo(() => simplifiedBalance(expenses, sharesOf), [expenses, sharesOf])
  const members = useMemo(
    () => data.members.filter((m) => m.group_id === id).map((m) => profileById(m.profile_id)).filter((p): p is NonNullable<typeof p> => !!p),
    [data.members, id, profileById],
  )
  const currency = me?.default_currency ?? 'CAD'

  if (!group || !me) {
    return (
      <>
        <PageHeader title="Group" onBack={() => navigate('/accounts')} />
        <EmptyState icon={<Users size={28} />} title="That group doesn’t exist" text="It may have been deleted." />
      </>
    )
  }

  const archived = !!group.archived_at
  const transferRows = balance.transfers.filter((t) => profileById(t.from) && profileById(t.to))

  const archive = async () => {
    setMenuOpen(false)
    await archiveGroup(group.id)
    toast('Group archived. Its expenses are kept, but it no longer counts towards balances.', 'info')
    navigate('/accounts')
  }

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2.5">
            <GroupAvatar group={group} size="sm" />
            {group.name}
          </span>
        }
        subtitle={group.description ?? `${expenses.filter((e) => !e.is_payment).length} expenses`}
        onBack={() => navigate('/accounts')}
        actions={
          <button type="button" onClick={() => setMenuOpen(true)} aria-label="Group options" className="-mr-2 inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-gray-600 hover:bg-gray-200/70">
            <MoreHorizontal size={22} />
          </button>
        }
      />

      <section className="rounded-3xl bg-surface p-5 shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
        <MemberBalances net={balance.net} currency={currency} />
        {transferRows.length > 0 && (
          <ul className="mt-3 space-y-1.5 border-t border-line pt-3 text-sm text-gray-700">
            {transferRows.map((t) => (
              <li key={`${t.from}>${t.to}`} className="flex items-center gap-1.5">
                <span className="font-semibold">{profileById(t.from)?.name}</span> should pay
                <span className="font-semibold">{profileById(t.to)?.name}</span>
                <span className="ml-auto font-semibold tabular-nums text-gray-900">{formatMoney(t.amount, currency)}</span>
              </li>
            ))}
          </ul>
        )}
        {!archived && (
          <div className="mt-4 grid grid-cols-3 gap-2">
            <Link to={`/add?group=${group.id}`} className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-brand text-sm font-semibold text-white shadow-sm hover:bg-brand-dark">
              <Plus size={18} /> Add
            </Link>
            <button type="button" onClick={() => setSettleOpen(true)} className="flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-surface text-sm font-semibold text-gray-800 ring-1 ring-line hover:bg-gray-50">
              <HandCoins size={17} /> Settle
            </button>
            <Link to={`/import/statement?group=${group.id}`} className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-surface text-sm font-semibold text-gray-800 ring-1 ring-line hover:bg-gray-50">
              <Upload size={17} /> Import
            </Link>
          </div>
        )}
      </section>

      <div className="sticky top-0 z-10 -mx-4 mt-4 bg-paper/90 px-4 py-2 backdrop-blur sm:mx-0 sm:px-0">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'expenses', label: 'Expenses' },
            { value: 'stats', label: 'Stats' },
            { value: 'members', label: 'Members' },
          ]}
        />
      </div>

      {tab === 'expenses' && <ExpensesList expenses={expenses} groupId={group.id} />}
      {tab === 'stats' && <Stats expenses={expenses} currency={currency} />}
      {tab === 'members' && (
        <MembersTab
          members={members}
          canEdit={!archived}
          onAdd={() => setMembersOpen(true)}
          onRemove={async (pid) => {
            if (members.length <= 1) {
              toast('A group needs at least one member.', 'error')
              return
            }
            await removeMember(group.id, pid)
          }}
        />
      )}

      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title="Group options">
        <div className="space-y-1">
          <MenuButton onClick={() => { setMenuOpen(false); setEditOpen(true) }} disabled={archived}>
            <Users size={18} /> Edit group
          </MenuButton>
          <MenuButton onClick={() => { setMenuOpen(false); setMembersOpen(true) }} disabled={archived}>
            <UserPlus size={18} /> Add or remove members
          </MenuButton>
          <MenuButton onClick={() => void archive()} danger>
            <Archive size={18} /> {archived ? 'Archived' : 'Archive group'}
          </MenuButton>
        </div>
      </Sheet>

      <GroupFormSheet open={editOpen} onClose={() => setEditOpen(false)} group={group} />
      <AddMembersSheet
        open={membersOpen}
        onClose={() => setMembersOpen(false)}
        title={group.name}
        current={members.map((m) => m.id)}
        onAdd={async (ids) => {
          await addMembers(group.id, ids)
          setMembersOpen(false)
        }}
      />
      <SettleUpSheet open={settleOpen} onClose={() => setSettleOpen(false)} scope={{ kind: 'group', id: group.id }} />
    </>
  )
}

function MenuButton({ children, onClick, danger, disabled }: { children: ReactNode; onClick: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40',
        danger ? 'text-negative hover:bg-rose-50' : 'text-gray-800 hover:bg-gray-100',
      )}
    >
      {children}
    </button>
  )
}

function ExpensesList({ expenses, groupId }: { expenses: ReturnType<typeof groupExpenses>; groupId: string }) {
  if (expenses.length === 0) {
    return (
      <div className="mt-3">
        <EmptyState
          icon={<Plus size={28} />}
          title="No expenses yet"
          text="Add the first one, or import a bank statement to add several at once."
          action={
            <Link to={`/add?group=${groupId}`} className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark">
              Add an expense
            </Link>
          }
        />
      </div>
    )
  }
  return (
    <div className="mt-3 space-y-4">
      {groupByMonth(expenses, (e) => e.expense_date).map((block) => (
        <section key={block.key}>
          <h3 className="mb-1.5 px-1 text-sm font-semibold text-ink-soft">{block.label}</h3>
          <div className="divide-y divide-line/70 overflow-hidden rounded-2xl bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
            {block.items.map((e) => (
              <ExpenseRow key={e.id} expense={e} />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

function Stats({ expenses, currency }: { expenses: ReturnType<typeof groupExpenses>; currency: string }) {
  const spend = expenses.filter((e) => !e.is_payment)
  const total = spend.reduce((s, e) => s + toCents(e.amount), 0)
  const byCategory = new Map<string, number>()
  for (const e of spend) {
    // A category the household has removed still counts: the money was spent under it.
    const key = isKnownCategory(e.category) ? e.category : 'General'
    byCategory.set(key, (byCategory.get(key) ?? 0) + toCents(e.amount))
  }
  const categories = [...byCategory.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)

  const months: { key: string; cents: number }[] = []
  const now = new Date()
  for (let i = 7; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    months.push({ key, cents: 0 })
  }
  for (const e of spend) {
    const m = months.find((x) => x.key === monthKey(e.expense_date))
    if (m) m.cents += toCents(e.amount)
  }
  const peak = Math.max(1, ...months.map((m) => m.cents))

  if (spend.length === 0) return <div className="mt-3"><EmptyState icon={<Plus size={28} />} title="Nothing to chart yet" text="Statistics appear once this group has a few expenses." /></div>

  return (
    <div className="mt-3 space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Total spent" value={formatMoneyCompact(total, currency)} />
        <Stat label="Expenses" value={String(spend.length)} />
        <Stat label="Average" value={formatMoneyCompact(Math.round(total / spend.length), currency)} />
      </div>

      <section className="rounded-2xl bg-surface p-5 shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
        <h3 className="mb-4 font-semibold">Spending by month</h3>
        <div className="flex h-44 gap-2">
          {months.map((m) => {
            // Bar heights come from flex-grow ratios rather than percentage heights, which collapse
            // in a bottom-aligned row: the fullest month takes the whole height, the rest scale to it.
            const ratio = m.cents / peak
            return (
              <div key={m.key} className="flex min-w-0 flex-1 flex-col" title={formatMoney(m.cents, currency)}>
                <div className="flex min-h-0 flex-1 flex-col">
                  <div style={{ flexGrow: 1 - ratio, flexBasis: 0 }} />
                  <div className="w-full rounded-t-md bg-brand/80" style={{ flexGrow: Math.max(ratio, 0.03), flexBasis: 0 }} />
                </div>
                <span className="mt-1.5 text-[11px] text-ink-soft">{monthLabel(m.key).slice(0, 3)}</span>
              </div>
            )
          })}
        </div>
      </section>

      <section className="rounded-2xl bg-surface p-5 shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
        <h3 className="mb-3 font-semibold">By category</h3>
        <ul className="space-y-3">
          {categories.map(([id, cents]) => {
            const def = categoryDef(id)
            const share = total ? cents / total : 0
            return (
              <li key={id}>
                <div className="mb-1 flex items-center gap-2 text-sm">
                  <CategoryIcon category={id} size="sm" />
                  <span className="min-w-0 flex-1 truncate font-medium">{def.label}</span>
                  <span className="tabular-nums text-gray-600">{formatMoney(cents, currency)}</span>
                  <span className="w-10 text-right text-xs text-ink-soft tabular-nums">{Math.round(share * 100)}%</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-gray-100">
                  <div className="h-full rounded-full" style={{ width: `${share * 100}%`, backgroundColor: def.color }} />
                </div>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-surface p-3.5 text-center shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
      <div className="text-xl font-bold tabular-nums">{value}</div>
      <div className="text-xs text-ink-soft">{label}</div>
    </div>
  )
}

function MembersTab({ members, canEdit, onAdd, onRemove }: { members: Profile[]; canEdit: boolean; onAdd: () => void; onRemove: (id: string) => Promise<void> }) {
  return (
    <div className="mt-3 rounded-2xl bg-surface p-2 shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
      <ul className="divide-y divide-line/70">
        {members.map((m) => (
          <li key={m.id} className="flex items-center gap-3 px-3 py-3">
            <Avatar profile={m} />
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{m.name}</div>
              <div className="text-xs text-ink-soft">{m.user_id ? 'Can sign in' : 'Tracked by you'}</div>
            </div>
            {canEdit && members.length > 1 && (
              <button type="button" onClick={() => void onRemove(m.id)} className="cursor-pointer rounded-lg px-3 py-1.5 text-sm font-medium text-negative hover:bg-rose-50">
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {canEdit && (
        <div className="p-2">
          <Button variant="secondary" full onClick={onAdd}>
            <UserPlus size={16} /> Add members
          </Button>
        </div>
      )}
    </div>
  )
}

export function AddMembersSheet({
  open,
  onClose,
  title,
  current,
  onAdd,
}: {
  open: boolean
  onClose: () => void
  title: string
  current: string[]
  onAdd: (ids: string[]) => Promise<void>
}) {
  const { data, me } = useApp()
  const [picked, setPicked] = useState<string[]>([])
  const candidates = liveProfiles(data)
    .filter((p) => !current.includes(p.id))
    .sort((a, b) => a.name.localeCompare(b.name))

  const toggle = (id: string) => setPicked((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))

  return (
    <Sheet
      open={open}
      onClose={() => {
        setPicked([])
        onClose()
      }}
      title={`Add to ${title}`}
      footer={
        <Button
          full
          size="lg"
          disabled={picked.length === 0}
          onClick={async () => {
            await onAdd(picked)
            setPicked([])
          }}
        >
          Add {picked.length || ''} member{picked.length === 1 ? '' : 's'}
        </Button>
      }
    >
      {candidates.length === 0 ? (
        <p className="py-4 text-sm text-ink-soft">Everyone you know is already in this group. Add more people from the Friends tab first.</p>
      ) : (
        <ul className="divide-y divide-line/70 rounded-xl ring-1 ring-line">
          {candidates.map((p) => {
            const checked = picked.includes(p.id)
            return (
              <li key={p.id}>
                <button type="button" onClick={() => toggle(p.id)} className={cn('flex w-full cursor-pointer items-center gap-3 px-3.5 py-3 text-left hover:bg-gray-50', checked && 'bg-brand/5')}>
                  <Avatar profile={p} size="sm" />
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {p.name}
                    {p.id === me?.id && <span className="ml-1 text-xs font-normal text-ink-soft">(you)</span>}
                  </span>
                  <span className={cn('h-5 w-5 rounded-md border-2', checked ? 'border-brand bg-brand' : 'border-gray-300')} />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Sheet>
  )
}
