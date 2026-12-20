import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { CalendarDays, Paperclip, RotateCcw, Search as SearchIcon, SlidersHorizontal, X } from 'lucide-react'
import { useApp } from '../lib/store/AppStore'
import type { Expense } from '../lib/types'
import { pickableCategories } from '../lib/categories'
import { byCategory, NO_METHOD } from '../lib/overview'
import { activeFilterCount, searchExpenses, type SearchFilters, type SearchSort } from '../lib/search'
import { formatMoney, parseMoneyInput } from '../lib/money'
import { cn } from '../lib/cn'
import { ExpenseRow } from '../components/ExpenseRow'
import { EmptyState, PageHeader, Select, inputClass } from '../components/ui'

const SORTS: { value: SearchSort; label: string }[] = [
  { value: 'date', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'largest', label: 'Largest amount' },
  { value: 'amount', label: 'Smallest amount' },
  { value: 'description', label: 'Name A–Z' },
]

/**
 * Search across every expense. The filters live in the address bar, so a search can be linked to
 * (the Overview charts do that) and survives a reload.
 */
export default function SearchPage() {
  const { data, me, profileById, paymentMethodById } = useApp()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const [filtersOpen, setFiltersOpen] = useState(false)

  const get = (key: string): string | null => params.get(key)
  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  const cents = (key: string): number | null => {
    const raw = get(key)
    return raw && /^\d+$/.test(raw) ? Number(raw) : null
  }

  const receiptParam = get('receipt')
  const filters: SearchFilters = {
    q: get('q') ?? '',
    category: get('category'),
    methodId: get('method'),
    group: get('group'),
    payerId: get('payer'),
    from: get('from'),
    to: get('to'),
    minCents: cents('min'),
    maxCents: cents('max'),
    receipt: receiptParam === 'y' || receiptParam === 'n' ? receiptParam : null,
    includePayments: get('payments') === '1',
    sort: SORTS.some((s) => s.value === get('sort')) ? (get('sort') as SearchSort) : 'date',
  }
  const active = activeFilterCount(filters)

  const groups = data.groups.filter((g) => !g.archived_at)
  const payers = useMemo(() => data.profiles.filter((p) => data.expenses.some((e) => e.payer_profile_id === p.id)).sort((a, b) => a.name.localeCompare(b.name)), [data.profiles, data.expenses])
  const groupsById = useMemo(() => new Map(data.groups.map((g) => [g.id, g.name])), [data.groups])
  const quickCategories = useMemo(() => byCategory(data.expenses.filter((e) => !e.is_payment)).slice(0, 8).map((c) => c.id), [data.expenses])

  const results = useMemo(
    () =>
      searchExpenses(
        data.expenses,
        filters,
        (e: Expense) => [e.group_id ? groupsById.get(e.group_id) : 'friends', profileById(e.payer_profile_id)?.name, e.payment_method_id ? paymentMethodById(e.payment_method_id)?.label : null].filter(Boolean).join(' '),
        (term) => pickableCategories().find((c) => c.id.toLowerCase().startsWith(term.toLowerCase()))?.id ?? null,
      ),
    [data.expenses, data.categories, filters, groupsById, profileById, paymentMethodById],
  )
  const currency = me?.default_currency ?? 'CAD'
  const total = results.reduce((s, e) => (e.is_payment ? s : s + Math.round(e.amount * 100)), 0)
  const realCount = results.filter((e) => !e.is_payment).length
  const clearAll = () => setParams(new URLSearchParams(), { replace: true })

  const filterCount = active + (filters.q ? 1 : 0)

  return (
    <>
      <PageHeader title="Search" onBack={() => navigate(-1)} />

      <div className="flex items-center gap-2">
        <div className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-xl bg-surface px-3.5 shadow-[0_1px_2px_rgba(16,24,40,0.06)] ring-1 ring-line focus-within:ring-2 focus-within:ring-brand/60">
          <SearchIcon size={18} className="shrink-0 text-gray-400" />
          <input
            autoFocus
            value={filters.q}
            onChange={(e) => set('q', e.target.value || null)}
            placeholder="Search expenses, notes…  try  >100  or  #groceries"
            aria-label="Search expenses"
            className="h-full min-w-0 flex-1 border-0 bg-transparent text-[15px] placeholder:text-gray-400 focus:outline-none"
          />
          {filters.q && (
            <button type="button" onClick={() => set('q', null)} aria-label="Clear search" className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-gray-500 hover:bg-gray-100">
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <button
          type="button"
          onClick={() => setFiltersOpen((v) => !v)}
          aria-expanded={filtersOpen}
          className={cn(
            'inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium ring-1 transition-colors',
            filtersOpen || active > 0 ? 'bg-gray-900 text-surface ring-gray-900' : 'bg-surface text-gray-700 ring-line hover:bg-gray-50',
          )}
        >
          <SlidersHorizontal size={14} /> Filters{active > 0 ? ` · ${active}` : ''}
        </button>
        {quickCategories.length > 0 &&
          (filters.category ? (
            <Chip on onClick={() => set('category', null)}>
              {filters.category} <X size={13} />
            </Chip>
          ) : (
            quickCategories.map((c) => <Chip key={c} onClick={() => set('category', c)}>{c}</Chip>)
          ))}
      </div>

      {filtersOpen && (
        <section className="mt-3 space-y-3 rounded-2xl bg-surface p-4 shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField label="Category">
              <Select value={filters.category ?? ''} onChange={(e) => set('category', e.target.value || null)}>
                <option value="">Any category</option>
                {/* A category chosen from a link may have been removed since; it can still be shown and cleared. */}
                {filters.category && !pickableCategories().some((c) => c.id === filters.category) && (
                  <option value={filters.category}>{filters.category}</option>
                )}
                {pickableCategories().map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </SelectField>
            <SelectField label="Paid with">
              <Select value={filters.methodId ?? ''} onChange={(e) => set('method', e.target.value || null)}>
                <option value="">Any way of paying</option>
                {data.paymentMethods.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                    {m.archived_at ? ' (hidden)' : ''}
                  </option>
                ))}
                <option value="none">{NO_METHOD}</option>
              </Select>
            </SelectField>
            <SelectField label="Group">
              <Select value={filters.group ?? ''} onChange={(e) => set('group', e.target.value || null)}>
                <option value="">Everywhere</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
                <option value="none">Friends (no group)</option>
              </Select>
            </SelectField>
            <SelectField label="Paid by">
              <Select value={filters.payerId ?? ''} onChange={(e) => set('payer', e.target.value || null)}>
                <option value="">Anyone</option>
                {payers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id === me?.id ? 'You' : p.name}
                  </option>
                ))}
              </Select>
            </SelectField>
            <div className="grid grid-cols-2 gap-3 sm:col-span-2">
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-gray-700">From</span>
                <input type="date" value={filters.from ?? ''} onChange={(e) => set('from', e.target.value || null)} className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-gray-700">To</span>
                <input type="date" value={filters.to ?? ''} onChange={(e) => set('to', e.target.value || null)} className={inputClass} />
              </label>
            </div>
            <MoneyInput label="At least" value={filters.minCents} onChange={(c) => set('min', c === null ? null : String(c))} />
            <MoneyInput label="At most" value={filters.maxCents} onChange={(c) => set('max', c === null ? null : String(c))} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Toggle on={filters.receipt === 'y'} onClick={() => set('receipt', filters.receipt === 'y' ? null : 'y')}>
              <Paperclip size={14} /> With a receipt
            </Toggle>
            <Toggle on={filters.includePayments} onClick={() => set('payments', filters.includePayments ? null : '1')}>
              Include settle-up payments
            </Toggle>
          </div>
        </section>
      )}

      <div className="mt-4 flex items-center justify-between gap-3">
        <div className="min-w-0 text-sm text-ink-soft">
          {results.length === 0 ? (
            'No expenses match'
          ) : (
            <>
              <span className="font-semibold text-gray-900">{realCount}</span> expense{realCount === 1 ? '' : 's'}
              {results.length !== realCount && <> (+{results.length - realCount} settle-ups)</>}
              {realCount > 0 && (
                <>
                  {' '}
                  · <span className="font-semibold tabular-nums text-gray-900">{formatMoney(total, currency)}</span>
                </>
              )}
            </>
          )}
        </div>
        {filterCount > 0 && (
          <button type="button" onClick={clearAll} className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-medium text-brand-ink hover:bg-brand/5">
            <RotateCcw size={14} /> Clear
          </button>
        )}
      </div>

      {results.length === 0 ? (
        <div className="mt-3">
          <EmptyState
            icon={<CalendarDays size={26} />}
            title={filterCount > 0 ? 'Nothing matches these filters' : 'No expenses yet'}
            text={filterCount > 0 ? 'Try fewer words, a wider date range, or clear the filters.' : 'Expenses you add will be searchable here.'}
            action={
              filterCount > 0 ? (
                <button type="button" onClick={clearAll} className="cursor-pointer rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark">
                  Clear filters
                </button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <ul className="mt-2 divide-y divide-line/70 overflow-hidden rounded-2xl bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
          {results.map((e) => (
            <ExpenseRow key={e.id} expense={e} />
          ))}
        </ul>
      )}

      {/* Sorting sits at the end on purpose: it is the thing you reach for once you see the list. */}
      <div className="mt-3 flex items-center justify-end gap-2">
        <span className="text-xs text-ink-soft">Sort</span>
        <Select aria-label="Sort results" value={filters.sort} onChange={(e) => set('sort', e.target.value)} className="w-44">
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </Select>
      </div>
    </>
  )
}

/**
 * A money field that keeps what is typed ("12." stays "12." while you finish it) and reports cents.
 * It empties itself when the limit is cleared from outside, e.g. by the Clear button.
 */
function MoneyInput({ label, value, onChange }: { label: string; value: number | null; onChange: (cents: number | null) => void }) {
  const [text, setText] = useState(value !== null ? String(value / 100) : '')
  useEffect(() => {
    if (value === null && parseMoneyInput(text) !== null) setText('')
  }, [value, text])
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-gray-700">{label}</span>
      <input
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          const cents = parseMoneyInput(e.target.value)
          onChange(cents !== null && cents > 0 ? cents : null)
        }}
        inputMode="decimal"
        placeholder="0.00"
        className={inputClass}
      />
    </label>
  )
}

function SelectField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-gray-700">{label}</span>
      {children}
    </label>
  )
}

function Chip({ on = false, onClick, children }: { on?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        'inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-3.5 py-1.5 text-sm font-medium ring-1 transition-colors',
        on ? 'bg-gray-900 text-surface ring-gray-900' : 'bg-surface text-gray-700 ring-line hover:bg-gray-50',
      )}
    >
      {children}
    </button>
  )
}

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        'inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium ring-1 transition-colors',
        on ? 'bg-brand/10 text-brand-ink ring-brand/40' : 'bg-surface text-gray-700 ring-line hover:bg-gray-50',
      )}
    >
      {children}
    </button>
  )
}
