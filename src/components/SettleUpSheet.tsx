import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, HandCoins } from 'lucide-react'
import { useApp } from '../lib/store/AppStore'
import { expensesBetween, friendProfiles, groupExpenses } from '../lib/derive'
import { pairwiseBalance, simplifiedBalance } from '../lib/scopes'
import { formatMoney } from '../lib/money'
import { Avatar } from './Avatar'
import { Select, Sheet } from './ui'

export type SettleScope = { kind: 'group'; id: string } | { kind: 'friend'; id: string }

const scopeValue = (s: SettleScope) => `${s.kind}:${s.id}`
const scopeFromValue = (v: string): SettleScope => {
  const [kind, id] = v.split(':')
  return kind === 'friend' ? { kind: 'friend', id: id ?? '' } : { kind: 'group', id: id ?? '' }
}

/** "Who should pay whom" for a group or a friendship, with buttons to record the payment. */
export function SettleUpSheet({ open, onClose, scope }: { open: boolean; onClose: () => void; scope?: SettleScope }) {
  const { data, me, sharesOf, profileById, recordPayment, toast } = useApp()
  const groups = data.groups.filter((g) => !g.archived_at)
  const friends = useMemo(() => (me ? friendProfiles(data, me.id, sharesOf) : []), [data, me, sharesOf])
  const [current, setCurrent] = useState<SettleScope>(scope ?? { kind: 'group', id: groups[0]?.id ?? '' })
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setCurrent(scope ?? (groups[0] ? { kind: 'group', id: groups[0].id } : friends[0] ? { kind: 'friend', id: friends[0].id } : { kind: 'group', id: '' }))
    // Re-initialise only when the sheet opens, not on every keystroke elsewhere.
  }, [open])

  const currency = me?.default_currency ?? 'CAD'

  const balance = useMemo(() => {
    if (!me) return { transfers: [], groupId: null as string | null }
    if (current.kind === 'group') {
      return { transfers: simplifiedBalance(groupExpenses(data, current.id), sharesOf).transfers, groupId: current.id }
    }
    const expenses = expensesBetween(data, sharesOf, me.id, current.id)
    const all = pairwiseBalance(expenses, sharesOf).transfers
    return { transfers: all.filter((t) => t.from === me.id || t.to === me.id), groupId: null }
  }, [current, data, me, sharesOf])

  const record = async (from: string, to: string, amount: number) => {
    if (!me || busy) return
    setBusy(true)
    try {
      await recordPayment({ group_id: balance.groupId, from, to, amountCents: amount })
      toast(`Payment recorded — ${profileById(from)?.name ?? 'someone'} paid ${profileById(to)?.name ?? 'someone'}`, 'success')
      onClose()
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not record the payment', 'error')
    } finally {
      setBusy(false)
    }
  }

  const scopeName = current.kind === 'group' ? data.groups.find((g) => g.id === current.id)?.name : profileById(current.id)?.name

  return (
    <Sheet open={open} onClose={onClose} title="Settle up">
      {groups.length + friends.length > 0 ? (
        <Select
          aria-label="Group or friend"
          value={scopeValue(current)}
          onChange={(e) => setCurrent(scopeFromValue(e.target.value))}
          className="mt-1"
        >
          {groups.map((g) => (
            <option key={g.id} value={`group:${g.id}`}>
              {g.name}
            </option>
          ))}
          {friends.map((f) => (
            <option key={f.id} value={`friend:${f.id}`}>
              {f.name}
            </option>
          ))}
        </Select>
      ) : (
        <p className="text-sm text-ink-soft">Create a group or add a friend first — there is nothing to settle yet.</p>
      )}

      {scopeName && balance.transfers.length === 0 && (
        <div className="mt-5 rounded-2xl bg-emerald-50 px-4 py-6 text-center">
          <HandCoins size={28} className="mx-auto mb-2 text-positive" />
          <p className="font-semibold text-emerald-800">All settled up in {scopeName}</p>
          <p className="mt-1 text-sm text-emerald-700">Nobody owes anything right now.</p>
        </div>
      )}

      {balance.transfers.length > 0 && (
        <>
          <p className="mt-4 mb-2 text-sm text-ink-soft">Only tick these off when the money has actually changed hands.</p>
          <ul className="space-y-2">
            {balance.transfers.map((t) => {
              const from = profileById(t.from)
              const to = profileById(t.to)
              if (!from || !to) return null
              const mine = me?.id === t.from || me?.id === t.to
              return (
                <li key={`${t.from}>${t.to}`} className="flex items-center gap-3 rounded-2xl bg-gray-50 px-4 py-3">
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <Avatar profile={from} size="sm" />
                    <span className="truncate text-sm font-medium">{from.id === me?.id ? 'You' : from.name}</span>
                    <span className="shrink-0 text-xs text-gray-500">pays</span>
                    <Avatar profile={to} size="sm" />
                    <span className="truncate text-sm font-medium">{to.id === me?.id ? 'you' : to.name}</span>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-semibold tabular-nums">{formatMoney(t.amount, currency)}</div>
                    {mine && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void record(t.from, t.to, t.amount)}
                        className="cursor-pointer text-sm font-semibold text-brand-ink hover:underline disabled:opacity-50"
                      >
                        Record payment
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
          <p className="mt-4 flex items-center gap-2 text-xs text-gray-500">
            <ArrowRight size={14} />
            Group balances are simplified, so a group of five can settle in a few payments instead of many.
          </p>
        </>
      )}
    </Sheet>
  )
}
