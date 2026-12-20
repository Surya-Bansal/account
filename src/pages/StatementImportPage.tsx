import { useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Banknote, Check, EyeOff, TriangleAlert } from 'lucide-react'
import { useApp } from '../lib/store/AppStore'
import type { ExpenseInput } from '../lib/store/types'
import type { Expense, MerchantRule } from '../lib/types'
import { describeColumns, extractStatement, readStatementFile, type StatementSource } from '../lib/import/statement'
import type { DateOrder } from '../lib/import/dates'
import type { ExtractedTxn, ExpenseSign } from '../lib/import/tabular'
import { createMatcher, type SuggestionSource } from '../lib/import/match'
import { defaultIgnoreReason } from '../lib/import/tabular'
import { fingerprints } from '../lib/import/fingerprint'
import { diceSimilarity, normalizeDescriptor } from '../lib/import/normalize'
import { CATEGORY_SECTIONS, DEFAULT_CATEGORY, isCategory, pickableCategories } from '../lib/categories'
import { formatMoney, fromCents } from '../lib/money'
import { formatDate, parseISODate } from '../lib/dates'
import { newId, nowISO } from '../lib/id'
import { cn } from '../lib/cn'
import { FilePick } from '../components/FilePick'
import { Pill } from '../components/Money'
import { Button, Card, Field, PageHeader, Select } from '../components/ui'

type Step = 'pick' | 'review' | 'done'
type Filter = 'selected' | 'all' | 'skipped' | 'duplicates' | 'uncategorised'
const NO_GROUP = '__none'
const DAY_MS = 24 * 60 * 60 * 1000

interface ReviewRow {
  id: string
  txn: ExtractedTxn
  fingerprint: string
  expenseId: string
  selected: boolean
  /** Why the row is left out by default. */
  skipReason: string | null
  duplicateOf: { id: string; description: string; date: string; exact: boolean } | null
  source: SuggestionSource
  reason: string
  key: string
  description: string
  category: string
  groupId: string
  payerId: string
}

const CHECK = (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 6 9 17l-5-5" />
  </svg>
)

/** Upload a bank statement; similar names are picked out and filed for you to confirm. */
export default function StatementImportPage() {
  const { data, me, commitImport } = useApp()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const preset = params.get('group')
  const homeGroup = data.groups.find((g) => g.kind === 'home' && !g.archived_at) ?? data.groups.find((g) => !g.archived_at)

  const [step, setStep] = useState<Step>('pick')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [source, setSource] = useState<StatementSource | null>(null)
  const [rows, setRows] = useState<ReviewRow[] | null>(null)
  const [info, setInfo] = useState<{ skipped: number; columns: string; signUncertain: boolean; datesUncertain: boolean; dateOrder: DateOrder } | null>(null)
  const [signChoice, setSignChoice] = useState<ExpenseSign>('auto')
  const [dateChoice, setDateChoice] = useState<DateOrder>('auto')
  const [groupId, setGroupId] = useState(preset ?? homeGroup?.id ?? NO_GROUP)
  const [payerId, setPayerId] = useState(me?.id ?? '')
  const [remember, setRemember] = useState(true)
  const [filter, setFilter] = useState<Filter>('selected')
  const [limit, setLimit] = useState(80)
  const [result, setResult] = useState<{ imported: number; rules: number; total: number; amount: number; groupId: string | null } | null>(null)

  if (!me) return null
  const currency = me.default_currency
  const groups = data.groups.filter((g) => !g.archived_at)
  const groupMembers = (id: string) => data.members.filter((m) => m.group_id === id).map((m) => m.profile_id)

  /** Parses the file and works out a first guess for every line. */
  const analyse = async (src: StatementSource, sign: ExpenseSign, order: DateOrder) => {
    const ex = extractStatement(src, { expenseSign: sign, dateOrder: order })
    const matcher = createMatcher({
      rules: data.rules,
      history: data.expenses
        .filter((e) => !e.is_payment && !e.deleted_at)
        .map((e) => ({ id: e.id, description: e.description, category: e.category, amount: e.amount, expense_date: e.expense_date })),
    })
    const prints = await fingerprints(ex.txns.map((t) => ({ date: t.date, amountCents: t.amount, description: t.description })))
    const imported = new Map(data.statementTxns.map((t) => [t.fingerprint, t]))
    const g = groupId === NO_GROUP ? '' : groupId
    const next: ReviewRow[] = ex.txns.map((txn, i) => {
      const s = matcher.suggest(txn.description)
      let duplicateOf: ReviewRow['duplicateOf'] = null
      const seen = imported.get(prints[i]!)
      if (seen) {
        const e = data.expenses.find((x) => x.id === seen.expense_id)
        duplicateOf = { id: seen.expense_id ?? '', description: e?.description ?? seen.description, date: seen.txn_date ?? '', exact: true }
      } else {
        const likely = findLikelyDuplicate(txn, data.expenses, s.description)
        if (likely) duplicateOf = { id: likely.id, description: likely.description, date: likely.expense_date, exact: false }
      }
      const ruleSkip = s.ignore ? 'Matches a rule you set to skip' : null
      const moneyIn = txn.direction === 'in' ? 'Money in — a payment, refund or deposit' : null
      const skipReason = duplicateOf ? (duplicateOf.exact ? 'Already imported from an earlier statement' : 'Looks like an expense you already have') : (ruleSkip ?? moneyIn ?? defaultIgnoreReason(txn.description))
      return {
        id: txn.id,
        txn,
        fingerprint: prints[i]!,
        expenseId: newId(),
        selected: !skipReason && !!txn.date,
        skipReason,
        duplicateOf,
        source: s.source,
        reason: s.reason,
        key: s.key,
        description: s.description || txn.description,
        // A suggestion is no use if it names a category the household has removed.
        category: isCategory(s.category) ? s.category : '',
        groupId: g,
        payerId,
      }
    })
    setRows(next)
    setInfo({ skipped: ex.skipped.length, columns: describeColumns(src), signUncertain: ex.signUncertain, datesUncertain: ex.datesUncertain, dateOrder: ex.dateOrder })
    return next.length
  }

  const load = async (file: File) => {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const src = await readStatementFile(file)
      const count = await analyse(src, signChoice, dateChoice)
      setSource(src)
      setNotice(src.warnings.join(' ') || (count === 0 ? 'No transactions could be read from this file.' : null))
      setStep('review')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read that file.')
    } finally {
      setBusy(false)
    }
  }

  const reparse = async (sign: ExpenseSign, order: DateOrder) => {
    if (!source) return
    setSignChoice(sign)
    setDateChoice(order)
    setBusy(true)
    try {
      await analyse(source, sign, order)
    } finally {
      setBusy(false)
    }
  }

  const patchRow = (id: string, patch: Partial<ReviewRow>) => setRows((list) => (list ? list.map((r) => (r.id === id ? { ...r, ...patch } : r)) : list))

  const include = (r: ReviewRow) => patchRow(r.id, { selected: true, skipReason: null, duplicateOf: r.duplicateOf?.exact ? null : r.duplicateOf })
  const exclude = (r: ReviewRow) => patchRow(r.id, { selected: false, skipReason: 'Skipped by you' })

  const chooseGroup = (id: string) => {
    setGroupId(id)
    setRows((list) => (list ? list.map((r) => ({ ...r, groupId: id === NO_GROUP ? '' : id })) : list))
    const members = id === NO_GROUP ? [] : groupMembers(id)
    if (!members.includes(payerId)) choosePayer(members[0] ?? me.id)
  }
  const choosePayer = (id: string) => {
    setPayerId(id)
    setRows((list) => (list ? list.map((r) => ({ ...r, payerId: id })) : list))
  }

  const counts = useMemo(() => {
    const list = rows ?? []
    return {
      selected: list.filter((r) => r.selected).length,
      all: list.length,
      skipped: list.filter((r) => !r.selected && !r.duplicateOf).length,
      duplicates: list.filter((r) => !!r.duplicateOf).length,
      uncategorised: list.filter((r) => r.selected && !r.category).length,
    }
  }, [rows])

  const visible = useMemo(() => {
    const list = rows ?? []
    const filtered = list.filter((r) => {
      switch (filter) {
        case 'selected':
          return r.selected
        case 'all':
          return true
        case 'skipped':
          return !r.selected && !r.duplicateOf
        case 'duplicates':
          return !!r.duplicateOf
        case 'uncategorised':
          return r.selected && !r.category
      }
    })
    return { items: filtered.slice(0, limit), total: filtered.length }
  }, [rows, filter, limit])

  const selectedTotal = (rows ?? []).filter((r) => r.selected).reduce((s, r) => s + r.txn.amount, 0)

  const runImport = async () => {
    if (!rows || !source) return
    setBusy(true)
    setError(null)
    try {
      const batchId = newId()
      const now = nowISO()
      const chosen = rows.filter((r) => r.selected)
      const built = chosen.map((r) => {
        // Like an expense added by hand, a line from someone's statement is theirs alone: it is
        // not split with the group unless that is changed on the expense afterwards.
        const participants = [r.payerId]
        const input: ExpenseInput = {
          new_id: r.expenseId,
          group_id: r.groupId || null,
          description: r.description.trim() || r.txn.description,
          amountCents: r.txn.amount,
          currency,
          category: r.category || DEFAULT_CATEGORY,
          date: r.txn.date ?? now.slice(0, 10),
          participants,
          payers: [{ profile_id: r.payerId, amount: r.txn.amount }],
          method: 'equal',
          source: 'statement_import',
          import_batch_id: batchId,
          created_at: now,
        }
        return { row: r, input }
      })

      // Turn what you confirmed into rules, so the next statement is even more automatic.
      const rules = new Map<string, MerchantRule>()
      if (remember) {
        for (const { row, input } of built) {
          if (!row.key || row.source === 'rule') continue
          const existing = data.rules.find((x) => x.key.toUpperCase() === row.key) ?? rules.get(row.key)
          rules.set(row.key, {
            id: existing?.id ?? newId(),
            key: row.key,
            match_names: [...new Set([...(existing?.match_names ?? []), row.txn.description])].slice(-6),
            description: input.description,
            category: input.category,
            group_id: input.group_id,
            payer_profile_id: row.payerId,
            ignore: false,
            use_count: (existing?.use_count ?? 0) + 1,
            created_by: me.id,
            last_used_at: now,
            created_at: existing?.created_at ?? now,
            updated_at: now,
          })
        }
      }

      const ok = await commitImport({
        batch: {
          id: batchId,
          kind: 'statement',
          file_name: source.fileName,
          source: source.bank ?? source.kind,
          account_label: null,
          payer_profile_id: payerId,
          group_id: groupId === NO_GROUP ? null : groupId,
          total_rows: rows.length,
          imported_rows: built.length,
          skipped_rows: rows.length - built.length,
          note: info ? `${info.columns}` : null,
          created_by: me.id,
          created_at: now,
        },
        expenses: built.map((b) => b.input),
        statementTxns: built.map(({ row }) => ({ id: newId(), fingerprint: row.fingerprint, expense_id: row.expenseId, txn_date: row.txn.date, description: row.txn.description, amount: fromCents(row.txn.amount) })),
        rules: [...rules.values()],
      })
      if (ok) {
        setResult({ imported: built.length, rules: rules.size, total: rows.length, amount: selectedTotal, groupId: groupId === NO_GROUP ? null : groupId })
        setStep('done')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The import could not be completed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Import a bank statement"
        subtitle={source?.fileName}
        onBack={() => (step === 'review' && rows ? setStep('pick') : navigate('/import'))}
      />
      {error && (
        <div role="alert" className="mb-3 flex items-start gap-2 rounded-xl bg-rose-50 px-4 py-3 text-sm font-medium text-negative">
          <TriangleAlert size={18} className="mt-px shrink-0" /> {error}
        </div>
      )}
      {notice && step === 'review' && <div role="status" className="mb-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">{notice}</div>}

      {step === 'pick' && (
        <>
          <FilePick accept=".pdf,.csv,.xlsx,.xls,.ofx,.qbo,.qfx,.txt" hint="PDF, CSV, Excel or OFX/QBO — Scotiabank, BMO, CIBC, PC Financial and others" onFile={(f) => void load(f)} busy={busy}>
            <Banknote size={26} />
          </FilePick>
          <ul className="mt-6 list-disc space-y-2 pl-5 text-sm text-ink-soft marker:text-gray-400">
            <li>Lines that look like payments, refunds, transfers or fees are left out by default.</li>
            <li>Similar names are matched against your past expenses and the names you’ve confirmed before.</li>
            <li>Anything you already imported from an earlier statement is skipped, even across overlapping date ranges.</li>
            <li>You review everything before a single expense is added.</li>
          </ul>
        </>
      )}

      {step === 'review' && rows && info && (
        <div className="space-y-3">
          <Card className="space-y-4 p-4">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {source?.bank && <Pill tone="blue">{source.bank}</Pill>}
              <Pill tone="gray">{source?.kind.toUpperCase()}</Pill>
              <span className="text-ink-soft">
                {counts.all} transactions · {counts.skipped + counts.duplicates} left out · {info.skipped} unreadable lines
              </span>
            </div>
            <p className="text-xs text-ink-soft">Read as: {info.columns}</p>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Add to group">
                <Select value={groupId} onChange={(e) => chooseGroup(e.target.value)}>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                  <option value={NO_GROUP}>No group (only you)</option>
                </Select>
              </Field>
              <Field label="Paid by" hint="Each line is theirs alone — not split with the group.">
                <Select value={payerId} onChange={(e) => choosePayer(e.target.value)}>
                  {(groupId === NO_GROUP ? [me.id] : groupMembers(groupId)).map((id) => (
                    <option key={id} value={id}>
                      {data.profiles.find((p) => p.id === id)?.name ?? 'Someone'}
                      {id === me.id ? ' (you)' : ''}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Amounts that are positive are" hint={info.signUncertain ? 'The file did not make this obvious.' : undefined}>
                <Select value={signChoice} onChange={(e) => void reparse(e.target.value as ExpenseSign, dateChoice)}>
                  <option value="auto">Decide automatically</option>
                  <option value="positive">Expenses</option>
                  <option value="negative">Payments and refunds</option>
                </Select>
              </Field>
              <Field label="Dates like 05/01 mean" hint={info.datesUncertain ? 'Nothing in the file proves the order.' : undefined}>
                <Select value={dateChoice} onChange={(e) => void reparse(signChoice, e.target.value as DateOrder)}>
                  <option value="auto">Decide automatically</option>
                  <option value="DMY">5 January (day first)</option>
                  <option value="MDY">May 1 (month first)</option>
                </Select>
              </Field>
            </div>

            <label className="flex cursor-pointer items-start gap-3">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="mt-0.5 h-5 w-5 cursor-pointer accent-brand" />
              <span className="text-sm font-medium">Remember the names I confirm, so next time they’re filed automatically</span>
            </label>
          </Card>

          <div className="scroll-thin -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <Chip on={filter === 'selected'} onClick={() => setFilter('selected')}>To add · {counts.selected}</Chip>
            <Chip on={filter === 'all'} onClick={() => setFilter('all')}>All · {counts.all}</Chip>
            <Chip on={filter === 'uncategorised'} onClick={() => setFilter('uncategorised')} disabled={counts.uncategorised === 0}>No category · {counts.uncategorised}</Chip>
            <Chip on={filter === 'duplicates'} onClick={() => setFilter('duplicates')} disabled={counts.duplicates === 0}>Duplicates · {counts.duplicates}</Chip>
            <Chip on={filter === 'skipped'} onClick={() => setFilter('skipped')} disabled={counts.skipped === 0}>Skipped · {counts.skipped}</Chip>
          </div>

          {counts.all === 0 ? (
            <Card className="p-8 text-center text-sm text-ink-soft">No transactions were found. Check the file is an account statement rather than a summary page.</Card>
          ) : (
            <ul className="divide-y divide-line/70 overflow-hidden rounded-2xl bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
              {visible.items.map((row) => (
                <ReviewListItem key={row.id} row={row} currency={currency} groups={groups.map((g) => ({ id: g.id, name: g.name }))} onPatch={patchRow} onInclude={() => include(row)} onExclude={() => exclude(row)} />
              ))}
              {visible.total > visible.items.length && (
                <li className="p-3 text-center">
                  <Button variant="ghost" onClick={() => setLimit((n) => n + 100)}>
                    Show 100 more
                  </Button>
                </li>
              )}
            </ul>
          )}

          <div className="sticky bottom-20 z-10 rounded-2xl bg-surface p-3 shadow-lg ring-1 ring-line">
            <Button full size="lg" disabled={busy || counts.selected === 0} onClick={() => void runImport()}>
              {busy ? 'Importing…' : `Add ${counts.selected} expense${counts.selected === 1 ? '' : 's'} · ${formatMoney(selectedTotal, currency)}`}
            </Button>
          </div>
        </div>
      )}

      {step === 'done' && result && (
        <Card className="animate-pop p-8 text-center">
          <span className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-positive">
            <Check size={32} />
          </span>
          <h2 className="text-xl font-bold">{result.imported} expenses added</h2>
          <p className="mt-1 text-sm text-ink-soft">
            {formatMoney(result.amount, currency)} in total. {result.rules > 0 ? `${result.rules} name${result.rules === 1 ? '' : 's'} remembered for next time.` : ''}{' '}
            {result.total - result.imported > 0 ? `${result.total - result.imported} lines were left out.` : ''}
          </p>
          {result.groupId && (
            <Link to={`/groups/${result.groupId}`} className="mt-5 inline-flex h-11 items-center justify-center rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark">
              Open the group
            </Link>
          )}
        </Card>
      )}
    </>
  )
}

function Chip({ on, onClick, disabled, children }: { on: boolean; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'shrink-0 cursor-pointer whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium ring-1 transition-colors disabled:cursor-not-allowed disabled:opacity-40',
        on ? 'bg-gray-900 text-surface ring-gray-900' : 'bg-surface text-gray-600 ring-line hover:bg-gray-50',
      )}
    >
      {children}
    </button>
  )
}

const SOURCE_STYLE: Record<SuggestionSource, { label: (reason: string) => string; tone: 'violet' | 'green' | 'blue' | 'amber' | 'gray' }> = {
  rule: { label: () => 'Rule', tone: 'violet' },
  history: { label: (r) => r.replace('Similar to ', '') || 'Like your expenses', tone: 'green' },
  directory: { label: () => 'Known merchant', tone: 'blue' },
  keyword: { label: () => 'Guess', tone: 'amber' },
  none: { label: () => 'New', tone: 'gray' },
}

function ReviewListItem({
  row,
  currency,
  groups,
  onPatch,
  onInclude,
  onExclude,
}: {
  row: ReviewRow
  currency: string
  groups: { id: string; name: string }[]
  onPatch: (id: string, patch: Partial<ReviewRow>) => void
  onInclude: () => void
  onExclude: () => void
}) {
  const badge = SOURCE_STYLE[row.source]
  return (
    <li className={cn('px-4 py-3', !row.selected && 'bg-gray-50/70')}>
      <div className="flex items-start gap-3">
        <button
          type="button"
          role="checkbox"
          aria-checked={row.selected}
          aria-label={row.selected ? 'Leave this line out' : 'Add this line'}
          onClick={row.selected ? onExclude : onInclude}
          className={cn('mt-0.5 flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md border-2 transition-colors', row.selected ? 'border-brand bg-brand text-white' : 'border-gray-300 bg-surface text-transparent')}
        >
          {CHECK}
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate font-mono text-[13px] text-gray-700" title={row.txn.description}>{row.txn.description}</span>
            <span className={cn('shrink-0 text-sm font-semibold tabular-nums', row.txn.direction === 'in' && 'text-positive')}>{formatMoney(row.txn.amount, currency)}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-ink-soft">
            <span>{row.txn.date ? formatDate(row.txn.date, 'short') : <span className="text-negative">no date</span>}</span>
            {row.selected ? (
              <Pill tone={badge.tone} title={row.reason}>{badge.label(row.reason)}</Pill>
            ) : (
              <span className="inline-flex items-center gap-1 text-amber-800">
                <EyeOff size={13} /> {row.skipReason}
              </span>
            )}
            {row.duplicateOf && (
              <Link to={`/expenses/${row.duplicateOf.id}`} className="font-medium text-brand-ink hover:underline" onClick={(e) => e.stopPropagation()}>
                {row.duplicateOf.description} · {formatDate(row.duplicateOf.date, 'short')}
              </Link>
            )}
          </div>
          {row.selected && (
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-[1fr_12rem_10rem]">
              <input
                value={row.description}
                onChange={(e) => onPatch(row.id, { description: e.target.value })}
                placeholder="Description"
                aria-label="Description"
                className="col-span-2 h-9 w-full rounded-lg border-0 bg-gray-50 px-2.5 text-sm text-gray-900 ring-1 ring-line focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand/60 sm:col-span-1"
              />
              <Select value={row.category} onChange={(e) => onPatch(row.id, { category: e.target.value })} aria-label="Category" className="h-9 [&>select]:h-9 [&>select]:text-sm">
                <option value="">No category</option>
                {CATEGORY_SECTIONS.map((s) => {
                  const options = pickableCategories().filter((c) => c.section === s.id)
                  if (options.length === 0) return null
                  return (
                    <optgroup key={s.id} label={s.title}>
                      {options.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </optgroup>
                  )
                })}
              </Select>
              <Select value={row.groupId} onChange={(e) => onPatch(row.id, { groupId: e.target.value })} aria-label="Group" className="h-9 [&>select]:h-9 [&>select]:text-sm">
                <option value="">No group</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </div>
      </div>
    </li>
  )
}

/** An expense with the same amount within a few days and a similar name is probably the same purchase. */
function findLikelyDuplicate(txn: ExtractedTxn, expenses: Expense[], suggestion: string): Expense | undefined {
  if (!txn.date) return undefined
  const a = normalizeDescriptor(txn.description).full
  for (const e of expenses) {
    if (e.deleted_at || Math.round(e.amount * 100) !== txn.amount) continue
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.expense_date)) continue
    if (Math.abs(parseISODate(txn.date).getTime() - parseISODate(e.expense_date).getTime()) > 3 * DAY_MS) continue
    if (suggestion && e.description.trim().toLowerCase() === suggestion.trim().toLowerCase()) return e
    const b = normalizeDescriptor(e.description).full
    if (a && b && (a.includes(b) || b.includes(a) || diceSimilarity(a, b) >= 0.6)) return e
  }
  return undefined
}
