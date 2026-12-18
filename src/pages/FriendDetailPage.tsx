import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { HandCoins, Plus, UsersRound } from 'lucide-react'
import { useApp } from '../lib/store/AppStore'
import { expensesBetween } from '../lib/derive'
import { pairwiseBalance } from '../lib/scopes'
import { formatMoney } from '../lib/money'
import { groupByMonth } from '../lib/dates'
import { Avatar } from '../components/Avatar'
import { ExpenseRow } from '../components/ExpenseRow'
import { SettleUpSheet, type SettleScope } from '../components/SettleUpSheet'
import { EmptyState, PageHeader } from '../components/ui'

export default function FriendDetailPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { data, me, sharesOf, profileById } = useApp()
  const [settleOpen, setSettleOpen] = useState(false)
  const friend = profileById(id)
  const expenses = useMemo(() => (me ? expensesBetween(data, sharesOf, me.id, id) : []), [data, me, sharesOf, id])
  const currency = me?.default_currency ?? 'CAD'

  if (!friend || !me) {
    return (
      <>
        <PageHeader title="Friend" onBack={() => navigate('/accounts')} />
        <EmptyState icon={<UsersRound size={28} />} title="That friend doesn’t exist" text="They may have been removed." />
      </>
    )
  }

  const transfers = pairwiseBalance(expenses, sharesOf).transfers.filter((t) => t.from === me.id || t.to === me.id)
  const myNet = transfers.reduce((s, t) => s + (t.to === me.id ? t.amount : -t.amount), 0)
  const scope: SettleScope = { kind: 'friend', id: friend.id }

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2.5">
            <Avatar profile={friend} size="sm" />
            {friend.name}
          </span>
        }
        subtitle={`${expenses.filter((e) => !e.is_payment).length} expense${expenses.filter((e) => !e.is_payment).length === 1 ? '' : 's'} outside of groups`}
        onBack={() => navigate('/accounts')}
      />

      <section className="rounded-3xl bg-surface p-5 shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
        <p className="text-sm text-ink-soft">Your balance with {friend.name}</p>
        {myNet === 0 ? (
          <p className="mt-1 text-2xl font-bold text-gray-800">You’re settled up</p>
        ) : (
          <p className="mt-1 text-2xl font-bold tabular-nums">
            {myNet > 0 ? (
              <span className="text-positive">
                {friend.name} owes you {formatMoney(myNet, currency)}
              </span>
            ) : (
              <span className="text-negative">
                You owe {friend.name} {formatMoney(-myNet, currency)}
              </span>
            )}
          </p>
        )}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Link to={`/add?friend=${friend.id}`} className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-brand text-sm font-semibold text-white shadow-sm hover:bg-brand-dark">
            <Plus size={18} /> Add expense
          </Link>
          <button type="button" onClick={() => setSettleOpen(true)} className="flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-surface text-sm font-semibold text-gray-800 ring-1 ring-line hover:bg-gray-50">
            <HandCoins size={17} /> Settle up
          </button>
        </div>
      </section>

      {expenses.length === 0 ? (
        <div className="mt-5">
          <EmptyState icon={<Plus size={28} />} title={`Nothing shared with ${friend.name} yet`} text="Expenses you add here sit outside of any group — a dinner, a cab, a gift." />
        </div>
      ) : (
        <div className="mt-5 space-y-4">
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
      )}

      <SettleUpSheet open={settleOpen} onClose={() => setSettleOpen(false)} scope={scope} />
    </>
  )
}
