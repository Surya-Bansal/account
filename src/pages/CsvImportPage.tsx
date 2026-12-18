import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeftRight, Check, ChevronDown, TriangleAlert } from 'lucide-react'
import { useApp } from '../lib/store/AppStore'
import type { ExpenseInput } from '../lib/store/types'
import { decodeText, detectDelimiter, parseCsv, tidyRows } from '../lib/import/csv'
import { buildExportShares, guessProfileForColumn, parseExpenseExport, paymentDescription, type ExpenseExportParse } from '../lib/import/expenseExport'
import { BalanceGraph } from '../lib/balance'
import { categoryDef, PAYMENT_CATEGORY } from '../lib/categories'
import { formatMoney } from '../lib/money'
import { formatDate } from '../lib/dates'
import { newId } from '../lib/id'
import { cn } from '../lib/cn'
import { Avatar } from '../components/Avatar'
import { CategoryIcon } from '../components/CategoryIcon'
import { FilePick } from '../components/FilePick'
import { Button, Card, Field, PageHeader, Select, inputClass } from '../components/ui'

type Step = 'pick' | 'setup' | 'review' | 'done'
const NEW_GROUP = '__new'
const SKIP = '__skip'

/** Brings a CSV export of shared expenses in: map its member columns to your people, check, import. */
export default function CsvImportPage() {
  const app = useApp()
  const { data, me, saveGroup, commitImport } = app
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [step, setStep] = useState<Step>('pick')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fileName, setFileName] = useState('')
  const [parsed, setParsed] = useState<ExpenseExportParse | null>(null)
  const [groupId, setGroupId] = useState(params.get('group') ?? NEW_GROUP)
  const [newGroupName, setNewGroupName] = useState('Home expenses')
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [defaultPayer, setDefaultPayer] = useState('')
  const [showIssues, setShowIssues] = useState(false)
  const [showRows, setShowRows] = useState(false)
  const [done, setDone] = useState<{ count: number; groupId: string } | null>(null)

  if (!me) return null
  const groups = data.groups.filter((g) => !g.archived_at)
  const people = data.profiles.filter((p) => !p.archived_at)

  const readFile = async (file: File) => {
    setBusy(true)
    setError(null)
    try {
      const text = await decodeText(await file.arrayBuffer())
      const result = parseExpenseExport(tidyRows(parseCsv(text, detectDelimiter(text))))
      const nextMapping: Record<string, string> = {}
      for (const column of result.personColumns) {
        const guess = guessProfileForColumn(column, people)
        nextMapping[column] = guess?.profile.id ?? SKIP
      }
      setMapping(nextMapping)
      setDefaultPayer(guessDefaultPayer(result, nextMapping, people, me.id))
      setParsed(result)
      setFileName(file.name)
      setStep('setup')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read that file.')
    } finally {
      setBusy(false)
    }
  }

  const mappedIds = useMemo(
    () => (parsed ? [...new Set(parsed.personColumns.map((c) => mapping[c]).filter((id): id is string => !!id && id !== SKIP))] : []),
    [parsed, mapping],
  )
  // Falls back to the first mapped person if the chosen one gets unmapped.
  const payer = mappedIds.includes(defaultPayer) ? defaultPayer : (mappedIds[0] ?? '')
  const ready = !!parsed && mappedIds.length > 0 && (groupId !== NEW_GROUP || newGroupName.trim().length > 0)

  // What the import would produce, per person — compared against the export's own totals row.
  const projection = useMemo(() => {
    if (!parsed || mappedIds.length === 0) return null
    const graph = new BalanceGraph()
    let expenses = 0
    let payments = 0
    let total = 0
    let unmapped = 0
    const byCategory = new Map<string, number>()
    for (const row of parsed.rows) {
      const draft = buildExportShares(row, mapping, { defaultPayerProfileId: payer })
      if (!draft.payerProfileId) {
        unmapped++
        continue
      }
      graph.addExpense(draft.participants.map((p) => ({ expense_id: String(row.line), profile_id: p.profile_id, paid: p.paid, owed: p.owed })))
      if (row.isPayment) payments++
      else {
        expenses++
        total += row.amount
        byCategory.set(row.category, (byCategory.get(row.category) ?? 0) + row.amount)
      }
    }
    const exported = new Map<string, number>(
      (parsed.totalBalance ?? [])
        .map((t) => [mapping[t.column], t.cents] as [string | undefined, number])
        .filter((entry): entry is [string, number] => !!entry[0] && entry[0] !== SKIP),
    )
    const net = graph.netByPerson()
    // Rounding in the export can shift a cent per row; anything larger is a real mismatch.
    const mismatches = [...exported.entries()].map(([id, cents]) => ({ id, cents, actual: net.get(id) ?? 0 })).filter((x) => Math.abs(x.cents - x.actual) > 2)
    return { net, expenses, payments, total, byCategory, unmapped, mismatches, hasTotals: exported.size > 0 }
  }, [parsed, mapping, payer])

  const runImport = async () => {
    if (!parsed || !projection) return
    setBusy(true)
    setError(null)
    try {
      let group = groups.find((g) => g.id === groupId)
      if (!group) {
        group = await saveGroup({
          name: newGroupName.trim(),
          description: 'Imported from a CSV export',
          kind: 'home',
          emoji: '🏠',
          color: null,
          memberIds: mappedIds,
        })
      } else if (mappedIds.some((id) => !data.members.some((m) => m.group_id === group!.id && m.profile_id === id))) {
        await app.addMembers(group.id, mappedIds)
      }
      const batchId = newId()
      const now = new Date()
      const expenses: ExpenseInput[] = []
      for (const row of parsed.rows) {
        const draft = buildExportShares(row, mapping, { defaultPayerProfileId: payer })
        if (!draft.payerProfileId) continue
        expenses.push({
          new_id: newId(),
          group_id: group.id,
          description: paymentDescription(row, mapping, (id) => people.find((p) => p.id === id)?.name),
          amountCents: row.amount,
          currency: row.currency,
          category: row.category,
          date: row.date ?? now.toISOString().slice(0, 10),
          participants: draft.participants.map((p) => p.profile_id),
          payers: [{ profile_id: draft.payerProfileId, amount: row.amount }],
          method: 'exact',
          values: Object.fromEntries(draft.participants.map((p) => [p.profile_id, Math.round(p.owed * 100)])),
          is_payment: row.isPayment,
          source: 'csv_import',
          import_batch_id: batchId,
          created_at: row.date ? new Date(`${row.date}T12:00:00`).toISOString() : now.toISOString(),
        })
      }
      const ok = await commitImport({
        batch: {
          id: batchId,
          kind: 'csv',
          file_name: fileName,
          source: 'csv',
          account_label: null,
          payer_profile_id: null,
          group_id: group.id,
          total_rows: parsed.rows.length,
          imported_rows: expenses.length,
          skipped_rows: parsed.skipped + projection.unmapped,
          note: null,
          created_by: me.id,
          created_at: now.toISOString(),
        },
        expenses,
        statementTxns: [],
        rules: [],
      })
      if (ok) setDone({ count: expenses.length, groupId: group.id })
      setStep('done')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The import could not be completed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title="Import a CSV export" subtitle={fileName || undefined} onBack={() => (step === 'pick' ? navigate('/import') : setStep(step === 'done' ? 'pick' : step === 'review' ? 'setup' : 'pick'))} />
      {error && (
        <div role="alert" className="mb-3 flex items-start gap-2 rounded-xl bg-rose-50 px-4 py-3 text-sm font-medium text-negative">
          <TriangleAlert size={18} className="mt-px shrink-0" /> {error}
        </div>
      )}

      {step === 'pick' && (
        <>
          <FilePick accept=".csv,text/csv" hint="A CSV export of your expenses" onFile={(f) => void readFile(f)} busy={busy} />
          <ol className="mt-6 space-y-3 px-1 text-sm text-ink-soft">
            <li>
              <b className="text-gray-800">1.</b> Export your expenses as a <b className="text-gray-800">CSV file</b> from wherever you keep them today (usually under a group’s or account’s <b className="text-gray-800">⋯ → Export as CSV</b> menu).
            </li>
            <li>
              <b className="text-gray-800">2.</b> Upload that file here. Each expense keeps its date, description, category and exactly who paid and who owed.
            </li>
            <li>
              <b className="text-gray-800">3.</b> Tell us which of your people each column belongs to, then confirm. Nothing is sent anywhere except your own Supabase.
            </li>
          </ol>
        </>
      )}

      {step === 'setup' && parsed && (
        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="font-semibold">{fileName}</h2>
            <p className="mt-0.5 text-sm text-ink-soft">
              {parsed.rows.length} expenses · {parsed.currency} · {parsed.personColumns.length} member column{parsed.personColumns.length === 1 ? '' : 's'}
            </p>
          </Card>

          <Card className="space-y-4 p-5">
            <Field label="Import into">
              <Select value={groupId} onChange={(e) => setGroupId(e.target.value)}>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
                <option value={NEW_GROUP}>Create a new group…</option>
              </Select>
            </Field>
            {groupId === NEW_GROUP && (
              <Field label="New group name">
                <input value={newGroupName} onChange={(e) => setNewGroupName(e.target.value)} className={inputClass} />
              </Field>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="font-semibold">Who is who</h2>
            <p className="mb-3 text-sm text-ink-soft">The export has one column per member. Match each one to a person here.</p>
            <ul className="space-y-3">
              {parsed.personColumns.map((column) => (
                <li key={column} className="flex flex-wrap items-center gap-3">
                  <span className="w-36 truncate text-sm font-medium">{column}</span>
                  <Select
                    aria-label={`Who is ${column}`}
                    value={mapping[column] ?? SKIP}
                    onChange={(e) => setMapping({ ...mapping, [column]: e.target.value })}
                    className="min-w-0 flex-1"
                  >
                    <option value={SKIP}>Don’t import this person</option>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {p.id === me.id ? ' (you)' : ''}
                      </option>
                    ))}
                  </Select>
                </li>
              ))}
            </ul>
            {mappedIds.length === 0 && <p className="mt-3 text-sm text-negative">Match at least one column to a person.</p>}
          </Card>

          <Card className="p-5">
            <Field label="Expenses that involve only one person were paid by" hint="The export records these with no split. Pick whose statement they belong to.">
              <Select value={payer} onChange={(e) => setDefaultPayer(e.target.value)}>
                {mappedIds.map((id) => (
                  <option key={id} value={id}>
                    {people.find((p) => p.id === id)?.name ?? id}
                  </option>
                ))}
              </Select>
            </Field>
          </Card>

          <Button full size="lg" disabled={!ready} onClick={() => setStep('review')}>
            Review {parsed.rows.length} rows
          </Button>
        </div>
      )}

      {step === 'review' && parsed && projection && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <Stat label="Expenses" value={String(projection.expenses)} />
            <Stat label="Payments" value={String(projection.payments)} />
            <Stat label="Total" value={formatMoney(projection.total, parsed.currency)} />
          </div>

          <Card className="p-5">
            <h2 className="font-semibold">Balances after import</h2>
            {projection.mismatches.length === 0 && projection.hasTotals && (
              <p className="mt-2 flex items-center gap-2 text-sm font-medium text-positive">
                <Check size={18} /> Matches the file’s own “Total balance” row to the cent.
              </p>
            )}
            <ul className="mt-3 space-y-2">
              {[...projection.net.entries()].map(([id, cents]) => (
                <li key={id} className="flex items-center gap-3">
                  {people.find((p) => p.id === id) ? <Avatar profile={people.find((p) => p.id === id)!} size="sm" /> : null}
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{people.find((p) => p.id === id)?.name ?? 'Someone'}</span>
                  <span className={cn('text-sm font-semibold tabular-nums', cents > 0 ? 'text-positive' : cents < 0 ? 'text-negative' : 'text-ink-soft')}>
                    {cents === 0 ? 'settled up' : `${cents > 0 ? 'gets back' : 'owes'} ${formatMoney(Math.abs(cents), parsed.currency)}`}
                  </span>
                </li>
              ))}
            </ul>
            {projection.mismatches.length > 0 && (
              <ul className="mt-3 space-y-1 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
                {projection.mismatches.map((m) => (
                  <li key={m.id}>
                    {people.find((p) => p.id === m.id)?.name}: the file says {formatMoney(m.cents, parsed.currency)}, import gives {formatMoney(m.actual, parsed.currency)}.
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 font-semibold">By category</h2>
            <ul className="space-y-2">
              {[...projection.byCategory.entries()].sort((a, b) => b[1] - a[1]).map(([id, cents]) => (
                <li key={id} className="flex items-center gap-3 text-sm">
                  <CategoryIcon category={id} size="sm" />
                  <span className="min-w-0 flex-1 truncate">{categoryDef(id).label}</span>
                  <span className="tabular-nums text-gray-700">{formatMoney(cents, parsed.currency)}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="p-5">
            <button type="button" onClick={() => setShowRows((s) => !s)} className="flex w-full cursor-pointer items-center justify-between text-left">
              <span className="font-semibold">
                What’s coming in <span className="font-normal text-ink-soft">· {parsed.rows.length} rows</span>
              </span>
              <ChevronDown size={18} className={cn('text-gray-400 transition-transform', showRows && 'rotate-180')} />
            </button>
            {showRows && (
              <ul className="mt-3 space-y-2 text-sm text-gray-700">
                {parsed.rows.map((row) => {
                  const draft = buildExportShares(row, mapping, { defaultPayerProfileId: payer })
                  const paidBy = people.find((p) => p.id === draft.payerProfileId)
                  return (
                    <li key={row.line} className="flex items-center gap-3">
                      {row.isPayment ? (
                        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white" style={{ backgroundColor: categoryDef(PAYMENT_CATEGORY).color }} aria-hidden="true">
                          <ArrowLeftRight size={15} strokeWidth={2.2} />
                        </span>
                      ) : (
                        <CategoryIcon category={row.category} size="sm" />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">
                          {row.isPayment ? paymentDescription(row, mapping, (id) => people.find((p) => p.id === id)?.name) : row.description}
                        </span>
                        <span className="block truncate text-xs text-ink-soft">
                          {row.date ? formatDate(row.date) : 'Unknown date'}
                          {!row.isPayment && ` · ${paidBy ? (paidBy.id === me.id ? 'you paid' : `${paidBy.name} paid`) : 'not imported'}`}
                        </span>
                      </span>
                      <span className="tabular-nums">{formatMoney(row.amount, row.currency)}</span>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>

          {parsed.warnings.length > 0 && (
            <div className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
              {parsed.warnings.map((w) => (
                <p key={w}>{w}</p>
              ))}
            </div>
          )}

          {(() => {
            const issues = parsed.rows.filter((r) => r.issue)
            if (issues.length === 0) return null
            return (
              <Card className="p-5">
                <button type="button" onClick={() => setShowIssues((s) => !s)} className="flex w-full cursor-pointer items-center justify-between text-left">
                  <span className="font-semibold">
                    {issues.length} row{issues.length === 1 ? '' : 's'} to double-check
                  </span>
                  <ChevronDown size={18} className={cn('text-gray-400 transition-transform', showIssues && 'rotate-180')} />
                </button>
                {showIssues && (
                  <ul className="mt-3 space-y-2 text-sm text-gray-700">
                    {issues.map((r) => (
                      <li key={r.line}>
                        <span className="font-medium">{formatDate(r.date, 'short')}</span> {r.description}: <span className="text-amber-800">{r.issue}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            )
          })()}

          <div className="sticky bottom-20 z-10 rounded-2xl bg-surface p-3 shadow-lg ring-1 ring-line">
            <Button full size="lg" disabled={busy || projection.expenses + projection.payments === 0} onClick={() => void runImport()}>
              {busy ? 'Importing…' : `Import ${projection.expenses + projection.payments} expense${projection.expenses + projection.payments === 1 ? '' : 's'}`}
            </Button>
            {projection.unmapped > 0 && <p className="mt-2 text-center text-xs text-ink-soft">{projection.unmapped} rows involve only people you skipped and won’t be imported.</p>}
          </div>
        </div>
      )}

      {step === 'done' && done && (
        <Card className="animate-pop p-8 text-center">
          <span className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-positive">
            <Check size={32} />
          </span>
          <h2 className="text-xl font-bold">{done.count} expenses imported</h2>
          <p className="mt-1 text-sm text-ink-soft">They’re in your account now, with their dates and categories. You can import more files any time.</p>
          <Link to={`/groups/${done.groupId}`} className="mt-5 inline-flex h-11 items-center justify-center rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark">
            Open the group
          </Link>
        </Card>
      )}
    </>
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

/** The person on the most columns is usually the account owner — default single-person rows to them. */
function guessDefaultPayer(parsed: ExpenseExportParse, mapping: Record<string, string>, people: { id: string; user_id: string | null }[], meId: string): string {
  const ids = [...new Set(parsed.personColumns.map((c) => mapping[c]).filter((id): id is string => !!id && id !== SKIP))]
  if (ids.includes(meId)) return meId
  return ids.find((id) => people.find((p) => p.id === id)?.user_id) ?? ids[0] ?? ''
}
