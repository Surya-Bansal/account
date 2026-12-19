import { useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeftRight, Check, ChevronDown, TriangleAlert } from 'lucide-react'
import { useApp } from '../lib/store/AppStore'
import type { ExpenseInput } from '../lib/store/types'
import { decodeText, detectDelimiter, parseCsv, tidyRows } from '../lib/import/csv'
import {
  buildExportShares,
  guessProfileForColumn,
  householdExpenses,
  householdNotes,
  parseExpenseExport,
  paymentDescription,
  planHousehold,
  sharedExpenses,
  type ExpenseExportParse,
  type ExportRow,
} from '../lib/import/expenseExport'
import { BalanceGraph } from '../lib/balance'
import { liveExpenses } from '../lib/derive'
import { categoryDef, PAYMENT_CATEGORY } from '../lib/categories'
import { formatMoney, toCents } from '../lib/money'
import { formatDate, todayISO } from '../lib/dates'
import { newId } from '../lib/id'
import { cn } from '../lib/cn'
import { Avatar } from '../components/Avatar'
import { CategoryIcon } from '../components/CategoryIcon'
import { FilePick } from '../components/FilePick'
import { Button, Card, Field, PageHeader, Segmented, Select, inputClass } from '../components/ui'

type Step = 'pick' | 'setup' | 'review' | 'done'
/**
 * How the file is brought in. 'household': every expense once, for the home, with nobody owing
 * anybody. 'shared': who paid and who owes what is kept for every expense, as the file has it.
 */
type Mode = 'household' | 'shared'
/** Whose name a household expense goes under: whoever the file says, or always the person importing. */
type PaidBy = 'file' | 'me'
const NEW_GROUP = '__new'
const SKIP = '__skip'

/** Brings a CSV export of expenses in: on its own (a household's spending) or shared, with balances kept. */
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
  const [mode, setMode] = useState<Mode>('household')
  const [paidBy, setPaidBy] = useState<PaidBy>('file')
  // History usually belongs to the home that already exists here; a new group is still one tap away.
  const [groupId, setGroupId] = useState(() => params.get('group') ?? data.groups.find((g) => !g.archived_at && g.kind === 'home')?.id ?? NEW_GROUP)
  const [newGroupName, setNewGroupName] = useState('Home expenses')
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [defaultPayer, setDefaultPayer] = useState('')
  const [importAnyway, setImportAnyway] = useState(false)
  const [done, setDone] = useState<{ count: number; groupId: string } | null>(null)

  if (!me) return null
  const groups = data.groups.filter((g) => !g.archived_at)
  const people = data.profiles.filter((p) => !p.archived_at)
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name

  const readFile = async (file: File) => {
    setBusy(true)
    setError(null)
    try {
      const text = await decodeText(await file.arrayBuffer())
      const result = parseExpenseExport(tidyRows(parseCsv(text, detectDelimiter(text))))
      const nextMapping: Record<string, string> = {}
      for (const column of result.personColumns) {
        const guess = guessProfileForColumn(column, people)
        if (guess) nextMapping[column] = guess.profile.id
      }
      setMapping(nextMapping)
      setDefaultPayer(guessDefaultPayer(result, nextMapping, people, me.id))
      setImportAnyway(false)
      setParsed(result)
      setFileName(file.name)
      setStep('setup')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read that file.')
    } finally {
      setBusy(false)
    }
  }

  const mappedIds = useMemo(() => (parsed ? [...new Set(parsed.personColumns.map((c) => mapping[c]).filter((id): id is string => !!id))] : []), [parsed, mapping])
  // Falls back to the first mapped person if the chosen one gets unmapped, and to you when nobody is mapped.
  const fallbackPayer = mappedIds.includes(defaultPayer) ? defaultPayer : (mappedIds[0] ?? me.id)
  const household = useMemo(
    () => (parsed ? planHousehold(parsed, mapping, { alwaysMe: paidBy === 'me', meId: me.id, fallbackPayerProfileId: fallbackPayer }) : null),
    [parsed, mapping, paidBy, me.id, fallbackPayer],
  )
  const ready = !!parsed && (mode === 'shared' ? mappedIds.length > 0 : true) && (groupId !== NEW_GROUP || newGroupName.trim().length > 0)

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
      const draft = buildExportShares(row, mapping, { defaultPayerProfileId: fallbackPayer })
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
        .filter((entry): entry is [string, number] => !!entry[0]),
    )
    const net = graph.netByPerson()
    // Rounding in the export can shift a cent per row; anything larger is a real mismatch.
    const mismatches = [...exported.entries()].map(([id, cents]) => ({ id, cents, actual: net.get(id) ?? 0 })).filter((x) => Math.abs(x.cents - x.actual) > 2)
    return { net, expenses, payments, total, byCategory, unmapped, mismatches, hasTotals: exported.size > 0 }
  }, [parsed, mapping, fallbackPayer, mappedIds.length])

  const expenseRows: ExportRow[] = mode === 'household' ? (household?.rows.map((r) => r.row) ?? []) : (parsed?.rows.filter((r) => !r.isPayment) ?? [])
  const incomingCount = mode === 'household' ? (household?.rows.length ?? 0) : (projection ? projection.expenses + projection.payments : 0)

  // Expenses already here with the same date, description and amount. Half the file matching, and
  // three at least, means the file was imported before — and would now be added a second time.
  const seen = new Set(liveExpenses(data).filter((e) => !e.is_payment).map((e) => `${e.expense_date}|${e.description.trim()}|${toCents(e.amount)}`))
  const alreadyThere = expenseRows.filter((r) => r.date && seen.has(`${r.date}|${r.description.trim()}|${r.amount}`)).length
  const looksImported = alreadyThere >= 3 && alreadyThere * 2 >= expenseRows.length

  // For the shared list: who paid each row ("Payment" for those), or that it is not imported at all.
  const sharedRowNotes = (): { row: ExportRow; note: string; description: string }[] =>
    (parsed?.rows ?? []).map((row) => {
      const payer = buildExportShares(row, mapping, { defaultPayerProfileId: fallbackPayer }).payerProfileId
      const note = !payer ? 'not imported' : row.isPayment ? 'Payment' : paidByLabel(payer)
      return { row, note, description: row.isPayment ? paymentDescription(row, mapping, nameOf) : row.description }
    })

  const runImport = async () => {
    if (!parsed || (mode === 'household' ? !household : !projection)) return
    const plan = household
    const shared = projection
    setBusy(true)
    setError(null)
    try {
      const now = new Date()
      const memberIds = mode === 'household' ? [...new Set(plan!.rows.map((r) => r.payerProfileId))] : mappedIds
      let group = groups.find((g) => g.id === groupId)
      if (!group) {
        group = await saveGroup({
          name: newGroupName.trim(),
          description: mode === 'household' ? 'Your household’s expenses' : 'Imported from a CSV export',
          kind: 'home',
          emoji: '🏠',
          color: null,
          memberIds,
        })
      } else if (memberIds.some((id) => !data.members.some((m) => m.group_id === group!.id && m.profile_id === id))) {
        await app.addMembers(group.id, memberIds)
      }
      const batchId = newId()
      const when = { groupId: group.id, batchId, today: todayISO(), now: now.toISOString() }
      const expenses: ExpenseInput[] =
        mode === 'household'
          ? householdExpenses(plan!, when)
          : sharedExpenses(parsed, mapping, { ...when, defaultPayerProfileId: fallbackPayer, nameOf })
      const skipped = mode === 'household' ? plan!.leftOut + plan!.unmapped : parsed.skipped + shared!.unmapped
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
          skipped_rows: skipped,
          note: mode === 'household' ? 'Household expenses only: each expense is recorded once, with no split' : null,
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

  const paidByLabel = (id: string) => (id === me.id ? 'you paid' : `${nameOf(id) ?? 'someone'} paid`)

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
              <b className="text-gray-800">2.</b> Upload that file here. Every expense keeps its date, description, category and amount.
            </li>
            <li>
              <b className="text-gray-800">3.</b> Choose whether it is your household’s own spending — nobody owes anybody — or expenses shared with people you settle up with. Nothing is sent anywhere except your own Supabase.
            </li>
          </ol>
        </>
      )}

      {step === 'setup' && parsed && (
        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="font-semibold">{fileName}</h2>
            <p className="mt-0.5 text-sm text-ink-soft">
              {parsed.rows.length} rows · {parsed.currency} · {parsed.personColumns.length} member column{parsed.personColumns.length === 1 ? '' : 's'}
            </p>
          </Card>

          <Card className="space-y-3 p-5">
            <h2 className="font-semibold">How to bring them in</h2>
            <Segmented<Mode>
              value={mode}
              onChange={setMode}
              options={[
                { value: 'household', label: 'Household only' },
                { value: 'shared', label: 'Shared, with balances' },
              ]}
            />
            <p className="text-sm leading-6 text-ink-soft">
              {mode === 'household'
                ? 'Each expense goes in once, for your household. Who paid is kept, but nothing is split and nobody owes anybody. Payments and settle-ups in the file are left out.'
                : 'Who paid and who owes what is kept for every expense, exactly as the file has it. For a trip, or people you settle up with.'}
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

          {mode === 'household' && (
          <Card className="space-y-4 p-5">
            <Labelled label="Record each expense as paid by" hint={paidBy === 'file' ? 'Read from the file, expense by expense.' : 'The file’s record of who paid is not kept. Nobody owes anything either way.'}>
              <Segmented<PaidBy>
                value={paidBy}
                onChange={setPaidBy}
                options={[
                  { value: 'file', label: 'Whoever the file says' },
                  { value: 'me', label: 'Always me' },
                ]}
              />
            </Labelled>
            {paidBy === 'file' && mappedIds.length > 1 && (
              <Field label="When the file doesn’t say who paid" hint="A few expenses have no amount against anyone.">
                <Select value={fallbackPayer} onChange={(e) => setDefaultPayer(e.target.value)}>
                  {mappedIds.map((id) => (
                    <option key={id} value={id}>
                      {nameOf(id)}
                      {id === me.id ? ' (you)' : ''}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </Card>
          )}

          {(mode === 'shared' || paidBy === 'file') && (
            <Card className="p-5">
              <h2 className="font-semibold">Who is who</h2>
              <p className="mb-3 text-sm text-ink-soft">
                {mode === 'household' ? 'The file has one column per member. Matching them is only used to record who paid each expense — nobody will owe anything.' : 'The file has one column per member. Match each one to a person here.'}
              </p>
              <ul className="space-y-3">
                {parsed.personColumns.map((column) => (
                  <li key={column} className="flex flex-wrap items-center gap-3">
                    <span className="w-36 truncate text-sm font-medium">{column}</span>
                    <Select aria-label={`Who is ${column}`} value={mapping[column] ?? SKIP} onChange={(e) => setMapping(withColumn(mapping, column, e.target.value))} className="min-w-0 flex-1">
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
              {mode === 'shared' && mappedIds.length === 0 && <p className="mt-3 text-sm text-negative">Match at least one column to a person.</p>}
            </Card>
          )}

          {mode === 'shared' && (
            <Card className="p-5">
              <Field label="Expenses that involve only one person were paid by" hint="The file records these with no split. Pick whose they are.">
                <Select value={fallbackPayer} onChange={(e) => setDefaultPayer(e.target.value)}>
                  {mappedIds.map((id) => (
                    <option key={id} value={id}>
                      {nameOf(id)}
                      {id === me.id ? ' (you)' : ''}
                    </option>
                  ))}
                </Select>
              </Field>
            </Card>
          )}

          <Button full size="lg" disabled={!ready} onClick={() => setStep('review')}>
            Review {incomingCount} expense{incomingCount === 1 ? '' : 's'}
          </Button>
        </div>
      )}

      {step === 'review' && parsed && mode === 'household' && household && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <Stat label="Expenses" value={String(household.rows.length)} />
            <Stat label="Left out" value={String(household.leftOut)} />
            <Stat label="Total" value={formatMoney(household.total, parsed.currency)} />
          </div>
          {household.leftOut > 0 && (
            <p className="px-1 text-sm leading-6 text-ink-soft">
              {household.leftOut} row{household.leftOut === 1 ? ' is' : 's are'} payments or settle-ups. They only move money between people, so they are not spending and stay out.
            </p>
          )}

          <Card className="p-5">
            <h2 className="font-semibold">Who paid</h2>
            <ul className="mt-3 space-y-2">
              {household.paidBy.map((p) => {
                const person = people.find((x) => x.id === p.profile_id)
                return (
                  <li key={p.profile_id} className="flex items-center gap-3">
                    {person ? <Avatar profile={person} size="sm" /> : <span className="h-8 w-8 shrink-0 rounded-full bg-gray-200" />}
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">
                      {p.profile_id === me.id ? 'You paid' : `${person?.name ?? 'Someone'} paid`}
                      <span className="font-normal text-ink-soft"> · {p.count} expense{p.count === 1 ? '' : 's'}</span>
                    </span>
                    <span className="text-sm font-semibold tabular-nums">{formatMoney(p.cents, parsed.currency)}</span>
                  </li>
                )
              })}
            </ul>
            <p className="mt-3 text-sm leading-6 text-ink-soft">Each expense is one person’s alone, so nothing is split: nobody owes anybody, and nothing from this file shows up under balances.</p>
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 font-semibold">By category</h2>
            <CategoryList byCategory={household.byCategory} currency={parsed.currency} />
          </Card>

          <RowList rows={household.rows.map((item) => ({ row: item.row, note: paidByLabel(item.payerProfileId) }))} />

          <AlreadyImported count={alreadyThere} of={expenseRows.length} show={looksImported} onAnyway={() => setImportAnyway(true)} anyway={importAnyway} />

          <ToDoubleCheck
            items={household.rows.map((item) => ({ line: item.row.line, date: item.row.date, description: item.row.description, notes: householdNotes(item, nameOf) }))}
          />

          <div className="sticky bottom-20 z-10 rounded-2xl bg-surface p-3 shadow-lg ring-1 ring-line">
            <Button full size="lg" disabled={busy || incomingCount === 0 || (looksImported && !importAnyway)} onClick={() => void runImport()}>
              {busy ? 'Importing…' : `Import ${incomingCount} expense${incomingCount === 1 ? '' : 's'} for the household`}
            </Button>
            {household.unmapped > 0 && <p className="mt-2 text-center text-xs text-ink-soft">{household.unmapped} rows have nobody matched and won’t be imported.</p>}
          </div>
        </div>
      )}

      {step === 'review' && parsed && mode === 'shared' && projection && (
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
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{nameOf(id) ?? 'Someone'}</span>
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
                    {nameOf(m.id)}: the file says {formatMoney(m.cents, parsed.currency)}, import gives {formatMoney(m.actual, parsed.currency)}.
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 font-semibold">By category</h2>
            <CategoryList byCategory={projection.byCategory} currency={parsed.currency} />
          </Card>

          <RowList rows={sharedRowNotes()} />

          {parsed.warnings.length > 0 && (
            <div className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
              {parsed.warnings.map((w) => (
                <p key={w}>{w}</p>
              ))}
            </div>
          )}

          <ToDoubleCheck items={parsed.rows.filter((r) => r.issue).map((r) => ({ line: r.line, date: r.date, description: r.description, notes: [r.issue!] }))} />

          <AlreadyImported count={alreadyThere} of={expenseRows.length} show={looksImported} onAnyway={() => setImportAnyway(true)} anyway={importAnyway} />

          <div className="sticky bottom-20 z-10 rounded-2xl bg-surface p-3 shadow-lg ring-1 ring-line">
            <Button full size="lg" disabled={busy || incomingCount === 0 || (looksImported && !importAnyway)} onClick={() => void runImport()}>
              {busy ? 'Importing…' : `Import ${incomingCount} expense${incomingCount === 1 ? '' : 's'}`}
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
          <p className="mt-1 text-sm leading-6 text-ink-soft">
            {mode === 'household'
              ? 'They’re in the group now, each one belonging to whoever paid it. Nobody owes anybody, and the settle-ups in the file were left out.'
              : 'They’re in your account now, with their dates, categories and balances. You can import more files any time.'}
          </p>
          <Link to={`/groups/${done.groupId}`} className="mt-5 inline-flex h-11 items-center justify-center rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark">
            Open the group
          </Link>
        </Card>
      )}
    </>
  )
}

/** A caption above a control, for controls that are not one form field (a set of buttons). */
function Labelled({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <span className="mb-1.5 block text-sm font-medium text-gray-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-soft">{hint}</span>}
    </div>
  )
}

/** Sets who a member column belongs to; "don't import" removes the match rather than standing in for a person. */
function withColumn(mapping: Record<string, string>, column: string, value: string): Record<string, string> {
  const next = { ...mapping }
  if (value === SKIP) delete next[column]
  else next[column] = value
  return next
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-surface p-3.5 text-center shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
      {/* A total in the thousands is a wide thing on a phone; it steps down a size rather than spill. */}
      <div className={cn('font-bold tabular-nums', value.length > 8 ? 'text-base' : value.length > 6 ? 'text-lg' : 'text-xl')}>{value}</div>
      <div className="text-xs text-ink-soft">{label}</div>
    </div>
  )
}

function CategoryList({ byCategory, currency }: { byCategory: Map<string, number>; currency: string }) {
  return (
    <ul className="space-y-2">
      {[...byCategory.entries()].sort((a, b) => b[1] - a[1]).map(([id, cents]) => (
        <li key={id} className="flex items-center gap-3 text-sm">
          <CategoryIcon category={id} size="sm" />
          <span className="min-w-0 flex-1 truncate">{categoryDef(id).label}</span>
          <span className="tabular-nums text-gray-700">{formatMoney(cents, currency)}</span>
        </li>
      ))}
    </ul>
  )
}

/** Every row that is about to come in, behind a fold — to check that nothing is missing. */
function RowList({ rows }: { rows: { row: ExportRow; note: string; description?: string }[] }) {
  const [show, setShow] = useState(false)
  return (
    <Card className="p-5">
      <button type="button" onClick={() => setShow((s) => !s)} className="flex w-full cursor-pointer items-center justify-between text-left">
        <span className="font-semibold">
          What’s coming in <span className="font-normal text-ink-soft">· {rows.length} rows</span>
        </span>
        <ChevronDown size={18} className={cn('text-gray-400 transition-transform', show && 'rotate-180')} />
      </button>
      {show && (
        <ul className="mt-3 space-y-2 text-sm text-gray-700">
          {rows.map(({ row, note, description }) => (
            <li key={row.line} className="flex items-center gap-3">
              {row.isPayment ? (
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white" style={{ backgroundColor: categoryDef(PAYMENT_CATEGORY).color }} aria-hidden="true">
                  <ArrowLeftRight size={15} strokeWidth={2.2} />
                </span>
              ) : (
                <CategoryIcon category={row.category} size="sm" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{description ?? row.description}</span>
                <span className="block truncate text-xs text-ink-soft">
                  {row.date ? formatDate(row.date) : 'Unknown date'} · {note}
                </span>
              </span>
              <span className="tabular-nums">{formatMoney(row.amount, row.currency)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

/** Rows something had to be assumed about, behind a fold. */
function ToDoubleCheck({ items }: { items: { line: number; date: string | null; description: string; notes: string[] }[] }) {
  const [show, setShow] = useState(false)
  const flagged = items.filter((i) => i.notes.length > 0)
  if (flagged.length === 0) return null
  return (
    <Card className="p-5">
      <button type="button" onClick={() => setShow((s) => !s)} className="flex w-full cursor-pointer items-center justify-between text-left">
        <span className="font-semibold">
          {flagged.length} row{flagged.length === 1 ? '' : 's'} to double-check
        </span>
        <ChevronDown size={18} className={cn('text-gray-400 transition-transform', show && 'rotate-180')} />
      </button>
      {show && (
        <ul className="mt-3 space-y-2 text-sm text-gray-700">
          {flagged.map((r) => (
            <li key={r.line}>
              <span className="font-medium">{formatDate(r.date, 'short')}</span> {r.description}: <span className="text-amber-800">{r.notes.join('; ')}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

/** The file has been imported before. It takes a deliberate second tap to add its expenses again. */
function AlreadyImported({ count, of, show, anyway, onAnyway }: { count: number; of: number; show: boolean; anyway: boolean; onAnyway: () => void }) {
  if (!show) return null
  return (
    <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
      <p className="font-semibold">This file looks like it is already here</p>
      <p className="mt-1 leading-6">
        {count} of {of} expenses are in your account already, with the same date, description and amount. Importing the file again would add every expense a second time.
      </p>
      {anyway ? (
        <p className="mt-3 font-medium">Adding them again, as you asked.</p>
      ) : (
        <Button variant="secondary" className="mt-3" onClick={onAnyway}>
          They’re different expenses — import anyway
        </Button>
      )}
    </div>
  )
}

/** The person on the most columns is usually the account owner — default single-person rows to them. */
function guessDefaultPayer(parsed: ExpenseExportParse, mapping: Record<string, string>, people: { id: string; user_id: string | null }[], meId: string): string {
  const ids = [...new Set(parsed.personColumns.map((c) => mapping[c]).filter((id): id is string => !!id))]
  if (ids.includes(meId)) return meId
  return ids.find((id) => people.find((p) => p.id === id)?.user_id) ?? ids[0] ?? ''
}
