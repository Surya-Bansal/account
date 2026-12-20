import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Calendar, Pencil, Trash2 } from 'lucide-react'
import { useApp } from '../lib/store/AppStore'
import { pairwiseBalance } from '../lib/scopes'
import { categoryDef, isKnownCategory } from '../lib/categories'
import { formatMoney, toCents } from '../lib/money'
import { formatDate, relativeTime } from '../lib/dates'
import { Avatar } from '../components/Avatar'
import { CategoryIcon } from '../components/CategoryIcon'
import { ReceiptImage } from '../components/ReceiptPhoto'
import { Pill } from '../components/Money'
import { Button, Card, EmptyState, PageHeader, Sheet } from '../components/ui'

export default function ExpenseDetailPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { data, me, sharesOf, profileById, paymentMethodById, deleteExpense, detachReceipt, toast } = useApp()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [receiptZoom, setReceiptZoom] = useState(false)
  const expense = data.expenses.find((e) => e.id === id)
  const group = expense?.group_id ? data.groups.find((g) => g.id === expense.group_id) : undefined

  if (!expense || expense.deleted_at || !me) {
    return (
      <>
        <PageHeader title="Expense" onBack={() => navigate(-1)} />
        <EmptyState icon={<Trash2 size={26} />} title="That expense doesn’t exist" text="It may have been deleted." />
      </>
    )
  }

  const shares = sharesOf(expense.id).filter((s) => profileById(s.profile_id))
  const payer = profileById(expense.payer_profile_id)
  const creator = profileById(expense.created_by)
  const currency = expense.currency
  const { transfers } = pairwiseBalance([expense], sharesOf)
  const amount = toCents(expense.amount)

  const remove = async () => {
    await deleteExpense(expense.id)
    toast(expense.is_payment ? 'Payment deleted' : 'Expense deleted', 'info')
    navigate(group ? `/groups/${group.id}` : expense.group_id ? '/' : '/accounts')
  }

  return (
    <>
      <PageHeader title={expense.is_payment ? 'Payment' : 'Expense'} onBack={() => navigate(-1)} actions={
        <Link to={`/add?edit=${expense.id}`} className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-surface px-3 text-sm font-semibold text-brand-ink ring-1 ring-brand/40 hover:bg-brand/5">
          <Pencil size={16} /> Edit
        </Link>
      } />

      <Card className="p-5">
        <div className="flex items-start gap-4">
          <CategoryIcon category={expense.is_payment ? 'Payment' : expense.category} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-xl font-bold">{expense.description}</h2>
            <div className="mt-0.5 text-sm text-ink-soft">
              {payer?.id === me.id ? 'You' : payer?.name ?? 'Someone'} paid <span className="font-semibold text-gray-800">{formatMoney(amount, currency)}</span>
            </div>
          </div>
          <div className="shrink-0 text-2xl font-bold tabular-nums">{formatMoney(amount, currency)}</div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {!expense.is_payment && isKnownCategory(expense.category) && <Pill tone="gray">{categoryDef(expense.category).label}</Pill>}
          <Pill tone="gray">
            <Calendar size={13} /> {formatDate(expense.expense_date, 'long')}
          </Pill>
          {group && !group.archived_at && (
            <Link to={`/groups/${group.id}`}>
              <Pill tone="violet">{group.name}</Pill>
            </Link>
          )}
          {expense.source !== 'manual' && <Pill tone="blue">{expense.source === 'csv_import' ? 'From a CSV export' : 'From a statement'}</Pill>}
          {!expense.is_payment && expense.payment_method_id && (
            <Pill tone="gray">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: paymentMethodById(expense.payment_method_id)?.color }} aria-hidden="true" />
              Paid with {paymentMethodById(expense.payment_method_id)?.label ?? 'another method'}
            </Pill>
          )}
        </div>
        {expense.notes && <p className="mt-4 whitespace-pre-wrap rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-700">{expense.notes}</p>}
      </Card>

      {!expense.is_payment && expense.receipt_path && (
        <Card className="mt-3 p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="font-semibold">Receipt</h3>
            <button
              type="button"
              onClick={() => {
                void detachReceipt(expense.id)
                toast('Receipt removed', 'info')
              }}
              className="cursor-pointer rounded-lg px-2 py-1 text-sm font-medium text-negative hover:bg-rose-50"
            >
              Remove
            </button>
          </div>
          <button type="button" onClick={() => setReceiptZoom(true)} aria-label="Show the receipt larger" className="block w-full cursor-zoom-in overflow-hidden rounded-xl">
            <ReceiptImage path={expense.receipt_path} className="max-h-80 w-full bg-gray-50 object-contain" />
          </button>
        </Card>
      )}

      <Card className="mt-3 p-5">
        <h3 className="mb-1 font-semibold">Split</h3>
        <ul className="divide-y divide-line/70">
          {shares.map((s) => {
            const p = profileById(s.profile_id)
            if (!p) return null
            return (
              <li key={s.profile_id} className="flex items-center gap-3 py-3">
                <Avatar profile={p} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">
                    {p.name}
                    {p.id === me.id && <span className="ml-1 text-xs font-normal text-ink-soft">(you)</span>}
                  </div>
                  <div className="text-xs text-ink-soft">
                    paid {formatMoney(toCents(s.paid), currency)} · owes {formatMoney(toCents(s.owed), currency)}
                  </div>
                </div>
                <div className={toCents(s.paid) - toCents(s.owed) > 0 ? 'text-positive' : toCents(s.paid) - toCents(s.owed) < 0 ? 'text-negative' : 'text-ink-soft'}>
                  <span className="text-xs">net </span>
                  <span className="font-semibold tabular-nums">{formatMoney(toCents(s.paid) - toCents(s.owed), currency)}</span>
                </div>
              </li>
            )
          })}
        </ul>
        {transfers.length > 0 && (
          <div className="mt-2 rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-700">
            {transfers.map((t) => (
              <div key={`${t.from}>${t.to}`}>
                <span className="font-semibold">{profileById(t.from)?.name}</span> owes <span className="font-semibold">{profileById(t.to)?.name}</span>{' '}
                <span className="font-semibold tabular-nums">{formatMoney(t.amount, currency)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <p className="mt-4 px-1 text-center text-xs text-ink-soft">
        Added{creator ? ` by ${creator.id === me.id ? 'you' : creator.name}` : ''} {relativeTime(expense.created_at)}
        {expense.updated_at !== expense.created_at && ` · edited ${relativeTime(expense.updated_at)}`}
      </p>

      <Button variant="danger" full className="mt-3" onClick={() => setConfirmDelete(true)}>
        <Trash2 size={16} /> Delete {expense.is_payment ? 'payment' : 'expense'}
      </Button>

      <Sheet
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={`Delete this ${expense.is_payment ? 'payment' : 'expense'}?`}
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" full onClick={() => setConfirmDelete(false)}>
              Keep it
            </Button>
            <Button variant="danger" full onClick={() => void remove()}>
              Delete
            </Button>
          </div>
        }
      >
        <p className="text-sm text-gray-700">
          “{expense.description}” ({formatMoney(amount, currency)}) will be removed from your balances. This shows up in the activity feed.
        </p>
      </Sheet>

      {receiptZoom && expense.receipt_path && (
        <button type="button" onClick={() => setReceiptZoom(false)} aria-label="Close the receipt" className="fixed inset-0 z-[60] flex cursor-zoom-out items-center justify-center bg-black/85 p-4">
          <ReceiptImage path={expense.receipt_path} className="max-h-full max-w-full rounded-lg object-contain" />
        </button>
      )}
    </>
  )
}
