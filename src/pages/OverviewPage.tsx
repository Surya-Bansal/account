import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, ChevronLeft, ChevronRight, Minus, TrendingDown, TrendingUp } from 'lucide-react'
import { useApp } from '../lib/store/AppStore'
import { isKnownCategory } from '../lib/categories'
import { formatDate, monthKey, monthLabel, toISODate, todayISO } from '../lib/dates'
import { formatMoney, formatMoneyCompact } from '../lib/money'
import {
  biggestExpenses,
  compareCategories,
  compareMonths,
  inMonth,
  monthShortLabel,
  recentMonths,
  scopeExpenses,
  shiftMonth,
  spending,
  summarizeMonth,
  yearInReview,
  type OverviewScope,
  type Slice,
} from '../lib/overview'
import { budgetStatuses } from '../lib/budgets'
import { detectRecurring, type RecurringBill } from '../lib/recurring'
import { cn } from '../lib/cn'
import { CategoryIcon } from '../components/CategoryIcon'
import { ExpenseRow } from '../components/ExpenseRow'
import { Pill } from '../components/Money'
import { EmptyState } from '../components/ui'

const SHADOW = 'shadow-[0_1px_2px_rgba(16,24,40,0.06),0_1px_3px_rgba(16,24,40,0.08)]'
const CADENCE_LABEL: Record<RecurringBill['cadence'], string> = { monthly: 'Monthly', 'every 2 months': 'Every 2 months', quarterly: 'Quarterly', yearly: 'Yearly' }

/** Last day of the month as an ISO date, for date-range links into the search page. */
function monthEnd(key: string): string {
  const [y, m] = key.split('-').map(Number)
  return toISODate(new Date(y ?? 1970, m ?? 1, 0))
}

function searchFor(month: string, extra: Record<string, string> = {}): string {
  const params = new URLSearchParams({ from: `${month}-01`, to: monthEnd(month), ...extra })
  return `/search?${params.toString()}`
}

export default function OverviewPage() {
  const { data, me, sharesOf } = useApp()
  const now = todayISO()
  const thisMonth = monthKey(now)
  const [month, setMonth] = useState(thisMonth)
  const [scope, setScope] = useState<OverviewScope>({ kind: 'all' })
  const [reviewYear, setReviewYear] = useState(Number(thisMonth.slice(0, 4)))
  const currency = me?.default_currency ?? 'CAD'

  const allScoped = useMemo(() => scopeExpenses(data.expenses, scope, me?.id ?? null, sharesOf), [data.expenses, scope, me?.id, sharesOf])
  // Totals are in your own currency; anything recorded in another is left out and mentioned below.
  const scoped = useMemo(() => allScoped.filter((e) => e.currency === currency), [allScoped, currency])
  const otherCurrencyCount = allScoped.length - scoped.length

  const summary = useMemo(() => summarizeMonth(month, inMonth(scoped, month), me?.id ?? null, sharesOf, data.paymentMethods), [month, scoped, me?.id, sharesOf, data.paymentMethods])
  const previousMonth = shiftMonth(month, -1)
  const comparison = useMemo(() => compareMonths(summary.totalCents, inMonth(scoped, previousMonth), month, now), [summary.totalCents, scoped, previousMonth, month, now])
  const categoryDiff = useMemo(() => compareCategories(inMonth(scoped, month), inMonth(scoped, previousMonth)), [scoped, month, previousMonth])
  const months = useMemo(
    () =>
      recentMonths(12, month).map((key) => ({
        key,
        label: monthShortLabel(key),
        cents: inMonth(scoped, key).reduce((s, e) => s + Math.round(e.amount * 100), 0),
      })),
    [scoped, month],
  )
  const largest = useMemo(() => biggestExpenses(inMonth(scoped, month), 5), [scoped, month])

  // Budgets cover the whole household whatever the filter above says.
  const budgetInput = useMemo(() => inMonth(spending(data.expenses).filter((e) => e.currency === currency), month), [data.expenses, currency, month])
  const budgets = useMemo(() => {
    const [y, m, d] = now.split('-').map(Number)
    const daysInMonth = new Date(y ?? 1970, m ?? 1, 0).getDate()
    const progress = month === thisMonth ? (d ?? 1) / daysInMonth : 1
    return budgetStatuses(budgetInput, data.budgets, progress)
  }, [budgetInput, data.budgets, month, now, thisMonth])
  const bills = useMemo(() => detectRecurring(scoped, now), [scoped, now])
  const review = useMemo(() => yearInReview(reviewYear, scoped, data.paymentMethods), [reviewYear, scoped, data.paymentMethods])
  if (!me) return null

  const groups = data.groups.filter((g) => !g.archived_at)
  const canGoForward = shiftMonth(month, 1) <= thisMonth
  const maxMonth = Math.max(1, ...months.map((m) => m.cents))
  const activeMonths = months.filter((m) => m.cents > 0)
  const average = activeMonths.length ? activeMonths.reduce((s, m) => s + m.cents, 0) / activeMonths.length : 0
  const maxReviewMonth = Math.max(1, ...review.months.map((m) => m.totalCents))
  const shownCategories = summary.categories.slice(0, 6)
  const restCategories = summary.categories.slice(6)
  const categoryTotal = summary.totalCents || 1
  const diffLabel = (cents: number) => (cents === 0 ? <span className="text-gray-400">—</span> : <span className={cn('font-semibold', cents > 0 ? 'text-negative' : 'text-positive')}>{formatMoney(cents, currency)}</span>)

  return (
    <>
      <header className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-2xl font-bold tracking-tight">Overview</h1>
        <div className="ml-auto flex items-center rounded-xl bg-surface p-1 ring-1 ring-line shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
          <NavButton label="Previous month" onClick={() => setMonth(previousMonth)}>
            <ChevronLeft size={18} />
          </NavButton>
          <span className="min-w-[9.5rem] text-center text-sm font-semibold">{monthLabel(month)}</span>
          <NavButton label="Next month" onClick={() => setMonth(shiftMonth(month, 1))} disabled={!canGoForward}>
            <ChevronRight size={18} />
          </NavButton>
          {month !== thisMonth && (
            <button type="button" onClick={() => setMonth(thisMonth)} className="ml-1 cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-semibold text-brand-ink transition-colors hover:bg-brand/5">
              This month
            </button>
          )}
        </div>
      </header>

      <div className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <ScopeChip on={scope.kind === 'all'} onClick={() => setScope({ kind: 'all' })}>
          Everything
        </ScopeChip>
        {groups.map((g) => (
          <ScopeChip key={g.id} on={scope.kind === 'group' && scope.id === g.id} onClick={() => setScope({ kind: 'group', id: g.id })}>
            {g.emoji ? `${g.emoji} ` : ''}
            {g.name}
          </ScopeChip>
        ))}
        <ScopeChip on={scope.kind === 'friends'} onClick={() => setScope({ kind: 'friends' })}>
          Friends
        </ScopeChip>
      </div>

      <section className="overflow-hidden rounded-3xl bg-hero p-5 text-white shadow-md sm:p-6">
        <div className="text-sm font-medium text-white/70">
          Spent in {monthLabel(month)}
          {comparison.samePoint ? ' so far' : ''}
        </div>
        <div className="mt-1 text-5xl font-bold tracking-tight tabular-nums">{formatMoney(summary.totalCents, currency)}</div>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <span className="text-white/80">
            Your share <span className="font-semibold text-white">{formatMoney(summary.myShareCents, currency)}</span>
          </span>
          <span className="text-white/80">
            {summary.count} expense{summary.count === 1 ? '' : 's'}
          </span>
          <Comparison comparison={comparison} previousMonth={previousMonth} current={summary.totalCents} />
        </div>
        {otherCurrencyCount > 0 && <p className="mt-3 text-xs text-white/60">{otherCurrencyCount} expense{otherCurrencyCount === 1 ? ' is' : 's are'} in another currency and not counted here.</p>}
      </section>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Panel
          title="By category"
          action={summary.count > 0 && <SmallLink to={searchFor(month)}>See all</SmallLink>}
        >
          {summary.count === 0 ? (
            <Quiet>No spending recorded in {monthLabel(month)}.</Quiet>
          ) : (
            <ul className="space-y-3">
              {shownCategories.map((c) => (
                <CategoryBar key={c.id} slice={c} total={categoryTotal} currency={currency} to={isKnownCategory(c.id) ? searchFor(month, { category: c.id }) : searchFor(month)} />
              ))}
              {restCategories.length > 0 && (
                <CategoryBar
                  slice={{ id: 'other', label: `${restCategories.length} more`, color: '#cbd5e1', cents: restCategories.reduce((s, c) => s + c.cents, 0), count: 0 }}
                  total={categoryTotal}
                  currency={currency}
                  to={searchFor(month)}
                />
              )}
            </ul>
          )}
        </Panel>

        <Panel title="Paid with" action={summary.count > 0 && <SmallLink to={searchFor(month)}>See all</SmallLink>}>
          {summary.count === 0 || summary.methods.every((m) => m.id === 'none') ? (
            <Quiet>Start choosing “Paid with” when you add an expense and this chart fills in.</Quiet>
          ) : (
            <div className="flex flex-col items-center gap-4 sm:flex-row">
              <Donut slices={summary.methods} totalCents={summary.totalCents} label={formatMoneyCompact(summary.totalCents, currency)} />
              <ul className="w-full min-w-0 flex-1 space-y-2">
                {summary.methods.map((m) => (
                  <li key={m.id} className="flex items-center gap-2 text-sm">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: m.color }} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate text-gray-800">{m.label}</span>
                    <span className="text-xs text-ink-soft">{Math.round((m.cents / categoryTotal) * 100)}%</span>
                    <span className="w-[5.5rem] text-right font-semibold tabular-nums">{formatMoney(m.cents, currency)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Panel>

        <Panel
          className="md:col-span-2"
          title="Month by month"
          sub={
            <>
              {monthLabel(month)}: <span className="font-semibold text-gray-800">{formatMoney(summary.totalCents, currency)}</span>
              {average > 0 && <> · average of the months with spending {formatMoney(Math.round(average), currency)}</>}
            </>
          }
        >
          {/* Values sit in their own row above the chart so they never squeeze the bars. */}
          <div className="mb-1 hidden gap-1 sm:gap-2 md:flex">
            {months.map((m) => (
              <span key={m.key} className="min-w-0 flex-1 text-center text-[10px] tabular-nums text-gray-500">
                {m.cents ? formatMoneyCompact(m.cents, currency) : ''}
              </span>
            ))}
          </div>
          <div className="relative h-40">
            <div className="absolute inset-0 flex items-end gap-1 sm:gap-2">
              {months.map((m) => (
                <div key={m.key} className="flex h-full min-w-0 flex-1 items-end" title={`${monthLabel(m.key)}: ${formatMoney(m.cents, currency)}`}>
                  <div
                    className={cn('w-full rounded-t-md transition-colors', m.key === month ? 'bg-brand' : 'bg-brand/25 hover:bg-brand/45')}
                    style={{ height: `${(m.cents / maxMonth) * 100}%`, minHeight: m.cents ? 3 : 0 }}
                  />
                </div>
              ))}
            </div>
            {average > 0 && (
              <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-gray-400" style={{ bottom: `${(average / maxMonth) * 100}%` }}>
                <span className="absolute left-0 top-0.5 rounded bg-surface/90 px-1 text-[10px] text-gray-500">average {formatMoneyCompact(Math.round(average), currency)}</span>
              </div>
            )}
          </div>
          <div className="mt-1.5 flex gap-1 sm:gap-2">
            {months.map((m) => (
              <span key={m.key} className={cn('min-w-0 flex-1 text-center text-[10px]', m.key === month ? 'font-semibold text-brand-ink' : 'text-gray-500')}>
                {m.label}
              </span>
            ))}
          </div>
        </Panel>

        <Panel title="Against last month" sub={`${monthShortLabel(month)} beside ${monthShortLabel(previousMonth)}`}>
          {categoryDiff.length === 0 ? (
            <Quiet>Nothing to compare yet.</Quiet>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs font-medium text-ink-soft">
                  <th className="pb-2 text-left font-medium">Category</th>
                  <th className="pb-2 text-right font-medium">{monthShortLabel(month)}</th>
                  <th className="pb-2 text-right font-medium">{monthShortLabel(previousMonth)}</th>
                  <th className="pb-2 text-right font-medium">Change</th>
                </tr>
              </thead>
              <tbody>
                {categoryDiff.slice(0, 7).map((r) => (
                  <tr key={r.category} className="border-t border-line/70">
                    {/* The category takes whatever room the three amounts leave. */}
                    <td className="w-full max-w-0 truncate py-2 text-[13px] font-medium sm:text-sm" title={r.category}>
                      <span className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle" style={{ backgroundColor: r.color }} aria-hidden="true" />
                      {r.category}
                    </td>
                    <td className="whitespace-nowrap pl-3 py-2 text-right text-[13px] tabular-nums sm:text-sm">{formatMoney(r.nowCents, currency)}</td>
                    <td className="whitespace-nowrap pl-3 py-2 text-right text-[13px] tabular-nums text-ink-soft sm:text-sm">{formatMoney(r.beforeCents, currency)}</td>
                    <td className="whitespace-nowrap pl-3 py-2 text-right text-[13px] tabular-nums sm:text-sm">{diffLabel(r.diffCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        <Panel title="Budgets" sub={month === thisMonth ? 'This month' : `How ${monthLabel(month)} ended`} action={<SmallLink to="/settings?section=budgets">Edit</SmallLink>}>
          {budgets.length === 0 ? (
            <Quiet>
              Set a monthly limit per category and track it here.{' '}
              <Link to="/settings?section=budgets" className="font-semibold text-brand-ink hover:underline">
                Set budgets
              </Link>
            </Quiet>
          ) : (
            <ul className="space-y-3.5">
              {budgets.map((b) => (
                <li key={b.category}>
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="flex min-w-0 items-center gap-2 font-medium">
                      <CategoryIcon category={b.category} size="sm" />
                      <span className="truncate">{b.category}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-gray-700">
                      {formatMoney(b.spentCents, currency)} <span className="text-gray-400">of</span> {formatMoney(b.limitCents, currency)}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-gray-100">
                    <div
                      className={cn('h-full rounded-full', b.state === 'over' ? 'bg-negative' : b.state === 'warning' ? 'bg-amber-500' : 'bg-positive')}
                      style={{ width: `${Math.min(100, b.used * 100)}%` }}
                    />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-xs text-ink-soft">
                    <span className={cn(b.state !== 'ok' && 'font-semibold', b.state === 'over' ? 'text-negative' : b.state === 'warning' ? 'text-amber-700' : 'text-ink-soft')}>
                      {b.state === 'over'
                        ? `${formatMoney(Math.abs(b.remainingCents), currency)} over`
                        : b.state === 'warning' && b.projectedCents !== null
                          ? `on pace for ${formatMoney(b.projectedCents, currency)}`
                          : `${formatMoney(b.remainingCents, currency)} left`}
                    </span>
                    <span className="tabular-nums">{Math.round(b.used * 100)}%</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Regular bills" sub="Recognised from what repeats">
          {bills.length === 0 ? (
            <Quiet>Nothing regular yet. A bill shows up here once it has been recorded three times at about the same interval.</Quiet>
          ) : (
            <>
              <ul className="divide-y divide-line/70">
                {bills.slice(0, 6).map((b) => (
                  <BillRow key={b.key} bill={b} currency={currency} />
                ))}
              </ul>
              {bills.length > 6 && <p className="mt-2 text-xs text-ink-soft">and {bills.length - 6} more</p>}
            </>
          )}
        </Panel>

        <Panel
          className="md:col-span-2"
          title="Year in review"
          action={
            <div className="flex items-center gap-1">
              <NavButton label="Previous year" onClick={() => setReviewYear(reviewYear - 1)}>
                <ChevronLeft size={16} />
              </NavButton>
              <span className="min-w-[3rem] text-center text-sm font-semibold tabular-nums">{reviewYear}</span>
              <NavButton label="Next year" onClick={() => setReviewYear(reviewYear + 1)} disabled={reviewYear >= Number(thisMonth.slice(0, 4))}>
                <ChevronRight size={16} />
              </NavButton>
            </div>
          }
        >
          {review.totalCents === 0 ? (
            <Quiet>No spending recorded in {reviewYear}.</Quiet>
          ) : (
            <>
              <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Fact label="For the year" value={formatMoney(review.totalCents, currency)} />
                <Fact label="Average a month" value={formatMoney(review.averageMonthCents, currency)} />
                <Fact label="Most spent on" value={review.topCategory?.label ?? '—'} />
                <Fact label="Largest purchase" value={review.biggestExpense ? formatMoney(Math.round(review.biggestExpense.amount * 100), currency) : '—'} note={review.biggestExpense?.description} />
              </div>
              <div className="flex h-48 items-end gap-1 sm:gap-2">
                {review.months.map((m) => (
                  <div key={m.key} className="flex h-full min-w-0 flex-1 flex-col justify-end" title={`${monthLabel(m.key)}: ${formatMoney(m.totalCents, currency)}`}>
                    {m.parts.map((p) => (
                      <div key={p.id} className="w-full first:rounded-t-md" style={{ height: `${(p.cents / maxReviewMonth) * 100}%`, minHeight: p.cents ? 2 : 0, backgroundColor: p.color }} />
                    ))}
                  </div>
                ))}
              </div>
              <div className="flex gap-1 sm:gap-2">
                {review.months.map((m) => (
                  <span key={m.key} className="min-w-0 flex-1 text-center text-[10px] text-gray-500">
                    {m.label}
                  </span>
                ))}
              </div>
              <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-gray-600">
                {review.legend.map((c) => (
                  <li key={c.id} className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: c.color }} aria-hidden="true" />
                    {c.label}
                  </li>
                ))}
              </ul>
            </>
          )}
        </Panel>

        <Panel className="md:col-span-2" title="Biggest purchases" sub={`In ${monthLabel(month)}`}>
          {largest.length === 0 ? (
            <Quiet>No spending recorded in {monthLabel(month)}.</Quiet>
          ) : (
            <ul className="divide-y divide-line/70">
              {largest.map((e) => (
                <ExpenseRow key={e.id} expense={e} />
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {data.expenses.length === 0 && (
        <div className="mt-4">
          <EmptyState icon={<TrendingUp size={28} />} title="Nothing recorded yet" text="Add your first expense and the overview starts taking shape." action={<SmallLink to="/add">Add an expense</SmallLink>} />
        </div>
      )}
    </>
  )
}

function NavButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  )
}

function ScopeChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        'shrink-0 cursor-pointer rounded-full px-3.5 py-1.5 text-sm font-medium ring-1 transition-colors',
        on ? 'bg-gray-900 text-surface ring-gray-900' : 'bg-surface text-gray-700 ring-line hover:bg-gray-50',
      )}
    >
      {children}
    </button>
  )
}

/** "▲ 12% more than by this time last month" — or the honest "nothing to compare against". */
function Comparison({ comparison, previousMonth, current }: { comparison: ReturnType<typeof compareMonths>; previousMonth: string; current: number }) {
  if (comparison.previousCents === 0) {
    return <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs text-white/80">{current > 0 ? `Nothing was recorded in ${monthLabel(previousMonth)}` : 'A fresh start'}</span>
  }
  const up = comparison.diffCents > 0
  const flat = comparison.diffCents === 0
  const Icon = flat ? Minus : up ? TrendingUp : TrendingDown
  const pct = comparison.pct === null ? '' : `${Math.abs(Math.round(comparison.pct * 100))}% `
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold', flat ? 'bg-white/10 text-white/80' : up ? 'bg-rose-400/20 text-rose-200' : 'bg-emerald-400/20 text-emerald-200')}>
      <Icon size={14} />
      {flat ? 'Same as' : `${pct}${up ? 'more' : 'less'} than`}
      <span className="font-medium">
        {comparison.samePoint ? 'by this time' : ''} {comparison.samePoint ? 'last month' : `in ${monthShortLabel(previousMonth)}`}
      </span>
    </span>
  )
}

function Panel({ title, sub, action, className = '', children }: { title: string; sub?: ReactNode; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={cn('rounded-2xl bg-surface p-4 sm:p-5', SHADOW, className)}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[15px] font-bold">{title}</h2>
          {sub && <div className="text-xs text-ink-soft">{sub}</div>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

function Quiet({ children }: { children: ReactNode }) {
  return <p className="py-3 text-sm leading-6 text-ink-soft">{children}</p>
}

function SmallLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="shrink-0 text-xs font-semibold text-brand-ink hover:underline">
      {children}
    </Link>
  )
}

function Fact({ label, value, note }: { label: string; value: string; note?: string | null }) {
  return (
    <div className="rounded-xl bg-gray-50 px-3 py-2.5">
      <div className="text-xs text-ink-soft">{label}</div>
      <div className="truncate text-[15px] font-bold tabular-nums" title={note ?? undefined}>
        {value}
      </div>
      {note && <div className="truncate text-xs text-gray-500">{note}</div>}
    </div>
  )
}

function CategoryBar({ slice, total, currency, to }: { slice: Slice; total: number; currency: string; to: string }) {
  const share = slice.cents / total
  return (
    <li>
      <Link to={to} className="block rounded-lg transition-colors hover:bg-gray-50">
        <div className="flex items-center gap-2 text-sm">
          <CategoryIcon category={slice.id} size="sm" className="h-6 w-6 rounded-md [&>svg]:h-3.5 [&>svg]:w-3.5" />
          <span className="min-w-0 flex-1 truncate font-medium text-gray-800">{slice.label}</span>
          <span className="text-xs tabular-nums text-ink-soft">{Math.round(share * 100)}%</span>
          <span className="w-[5.5rem] text-right font-semibold tabular-nums">{formatMoney(slice.cents, currency)}</span>
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-gray-100">
          <div className="h-full rounded-full" style={{ width: `${Math.max(1.5, share * 100)}%`, backgroundColor: slice.color }} />
        </div>
      </Link>
    </li>
  )
}

/** Ring chart: one arc per way of paying, the month's total in the middle. */
function Donut({ slices, totalCents, label }: { slices: Slice[]; totalCents: number; label: string }) {
  const size = 148
  const thickness = 20
  const radius = (size - thickness) / 2
  const circumference = 2 * Math.PI * radius
  const middle = size / 2
  let offset = 0
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0" role="img" aria-label="Spending by way of paying">
      <circle cx={middle} cy={middle} r={radius} fill="none" stroke="var(--color-gray-100)" strokeWidth={thickness} />
      {slices
        .filter((s) => s.cents > 0)
        .map((s) => {
          const length = (s.cents / totalCents) * circumference
          const arc = <circle key={s.id} cx={middle} cy={middle} r={radius} fill="none" stroke={s.color} strokeWidth={thickness} strokeDasharray={`${Math.max(0, length - 2)} ${circumference - length + 2}`} strokeDashoffset={-offset} transform={`rotate(-90 ${middle} ${middle})`} />
          offset += length
          return arc
        })}
      <text x={middle} y={middle} textAnchor="middle" dominantBaseline="central" className="fill-gray-900 text-base font-bold">
        {label}
      </text>
    </svg>
  )
}

function BillRow({ bill, currency }: { bill: RecurringBill; currency: string }) {
  const tone = bill.status === 'overdue' ? 'text-negative' : bill.status === 'due soon' ? 'text-amber-700' : 'text-gray-800'
  return (
    <li className="flex items-center gap-3 py-2.5">
      <CategoryIcon category={bill.category} size="sm" />
      <div className="min-w-0 flex-1">
        <Link to={`/search?q=${encodeURIComponent(bill.description)}`} className="block truncate text-sm font-medium hover:underline">
          {bill.description}
        </Link>
        <div className="flex flex-wrap items-center gap-x-2 text-xs text-ink-soft">
          <span>{CADENCE_LABEL[bill.cadence]}</span>
          <span className="tabular-nums">· {formatMoney(bill.typicalCents, currency)}</span>
          {bill.unusual && (
            <Pill tone="amber" className="tabular-nums">
              {bill.unusual === 'higher' ? <TrendingUp size={12} /> : <TrendingDown size={12} />} {bill.unusual} than usual
            </Pill>
          )}
        </div>
      </div>
      <div className="shrink-0 text-right text-xs leading-5">
        <div className={cn('font-semibold', tone)}>{bill.status === 'overdue' ? 'Not seen since' : bill.status === 'due soon' ? 'Due' : 'Next'}</div>
        <div className="flex items-center justify-end gap-1 text-ink-soft">
          <CalendarDays size={12} /> {formatDate(bill.nextDate, 'short')}
        </div>
      </div>
    </li>
  )
}
