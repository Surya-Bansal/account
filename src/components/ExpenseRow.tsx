import { Link } from 'react-router-dom'
import { ArrowLeftRight, Paperclip } from 'lucide-react'
import { useApp } from '../lib/store/AppStore'
import { categoryDef, PAYMENT_CATEGORY } from '../lib/categories'
import { formatMoney, toCents } from '../lib/money'
import { formatDate } from '../lib/dates'
import { cn } from '../lib/cn'
import { CategoryIcon } from './CategoryIcon'
import { MethodBadge } from './PaymentBadge'

/**
 * One expense in a list: icon, what and who paid on the left, the date and what each person
 * gets back / owes on the right. The date sits above the amounts so neither gets clipped on
 * a phone-width row. The way it was paid and a receipt are noted under the description.
 */
export function ExpenseRow({
  expense,
}: {
  expense: { id: string; description: string; amount: number; currency: string; category: string; expense_date: string; payer_profile_id: string; is_payment: boolean; payment_method_id?: string | null; receipt_path?: string | null }
}) {
  const { sharesOf, profileById, me } = useApp()
  const shares = sharesOf(expense.id)
  const payer = profileById(expense.payer_profile_id)
  return (
    <Link to={`/expenses/${expense.id}`} className="flex items-start gap-3 px-4 py-2.5 transition-colors hover:bg-gray-50 active:bg-gray-100">
      {expense.is_payment ? (
        <span className="inline-flex h-10 w-10 shrink-0 place-self-center items-center justify-center rounded-xl text-white" style={{ backgroundColor: categoryDef(PAYMENT_CATEGORY).color }} aria-hidden="true">
          <ArrowLeftRight size={18} strokeWidth={2.2} />
        </span>
      ) : (
        <CategoryIcon category={expense.category} className="place-self-center" />
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium text-gray-900">{expense.description}</div>
        {/* The way it was paid and the receipt drop onto their own line when the row is a narrow one. */}
        <div className="flex flex-wrap items-center gap-x-1.5 text-xs leading-5 text-ink-soft">
          <span className="min-w-0 truncate">
            {expense.is_payment
              ? 'Payment'
              : `${payer?.id === me?.id ? 'You' : payer?.name ?? 'Someone'} paid ${formatMoney(toCents(expense.amount), expense.currency)}`}
          </span>
          {!expense.is_payment && expense.payment_method_id && <MethodBadge id={expense.payment_method_id} className="max-w-[9rem] shrink-0" />}
          {expense.receipt_path && (
            <span className="inline-flex shrink-0 items-center gap-0.5 text-gray-400" title="Receipt attached" aria-label="Receipt attached">
              <Paperclip size={12} />
            </span>
          )}
        </div>
      </div>
      <div className="shrink-0 pt-0.5 text-right text-[13px] leading-5">
        <div className="text-xs leading-5 text-gray-400">{formatDate(expense.expense_date, 'short')}</div>
        {shares.slice(0, 3).map((s) => {
          const net = toCents(s.paid) - toCents(s.owed)
          const isMe = s.profile_id === me?.id
          const who = isMe ? 'you' : (profileById(s.profile_id)?.name ?? 'someone')
          // A payment is money moving back, so the payer "paid" and the receiver "received" rather than getting anything back.
          const verb = expense.is_payment
            ? net > 0 ? 'paid' : net < 0 ? 'received' : ''
            : net > 0 ? (isMe ? 'get back' : 'gets back') : net < 0 ? (isMe ? 'owe' : 'owes') : ''
          return (
            <div key={s.profile_id} className={cn('tabular-nums', net > 0 ? 'text-positive' : net < 0 ? 'text-negative' : 'text-gray-400')}>
              {who} {verb}
              {net !== 0 && ` ${formatMoney(Math.abs(net), expense.currency)}`}
            </div>
          )
        })}
        {shares.length > 3 && <div className="text-xs text-gray-400">+{shares.length - 3} more</div>}
      </div>
    </Link>
  )
}
