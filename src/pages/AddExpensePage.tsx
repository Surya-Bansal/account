import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { Camera, ChevronDown, Plus, Sparkles, X } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useApp } from '../lib/store/AppStore'
import type { SplitMethod } from '../lib/types'
import { computeOwed, SPLIT_METHOD_LABELS, validateSplit, type PayerShare } from '../lib/split'
import { CATEGORY_SECTIONS, categoryDef, frequentCategories, isCategory, pickableCategories } from '../lib/categories'
import { formatMoney, parseMoneyInput } from '../lib/money'
import { todayISO } from '../lib/dates'
import { lastEntryFor, suggestEntries, type Suggestion } from '../lib/suggest'
import { shrinkReceipt, sizeLabel } from '../lib/receipts'
import { cn } from '../lib/cn'
import { Avatar } from '../components/Avatar'
import { CategoryIcon } from '../components/CategoryIcon'
import { ReceiptImage } from '../components/ReceiptPhoto'
import { Button, Field, PageHeader, Segmented, Select, Sheet, inputClass } from '../components/ui'

type With = { kind: 'group'; id: string } | { kind: 'friends'; ids: string[] }

const CURRENCIES = ['CAD', 'USD', 'INR', 'EUR', 'GBP', 'AUD', 'AED', 'SGD']
const LAST_GROUP_KEY = 'accounts.lastGroup'
const LAST_METHOD_KEY = 'accounts.lastMethod'
const MULTIPLE = '__multiple'

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b)
}

function toInputValue(method: SplitMethod, owedCents: number, amountCents: number): string {
  if (method === 'exact') return (owedCents / 100).toFixed(2)
  if (method === 'percent') return amountCents ? ((owedCents / amountCents) * 100).toFixed(2) : '0'
  return String(owedCents)
}

export default function AddExpensePage() {
  const { data, me, sharesOf, profileById, paymentMethods, saveExpense, toast } = useApp()
  const [params] = useSearchParams()
  const navigate = useNavigate()

  const editId = params.get('edit')
  const editing = editId ? data.expenses.find((e) => e.id === editId && !e.deleted_at) : undefined
  const presetGroup = params.get('group')
  // "?group=none" asks for an expense shared with friends outside any group.
  const noGroup = presetGroup === 'none'
  const presetFriend = params.get('friend')

  const groups = data.groups.filter((g) => !g.archived_at)
  const friendIds = data.friendships.filter((f) => f.profile_id === me?.id).map((f) => f.friend_id)
  // What was entered before, for suggestions and for filling in the same thing again.
  const history = useMemo(() => data.expenses.filter((e) => !e.is_payment), [data.expenses])

  const backTo = editing ? `/expenses/${editing.id}` : noGroup ? '/accounts' : presetGroup ? `/groups/${presetGroup}` : presetFriend ? `/friends/${presetFriend}` : '/'

  // ---- starting values: from the expense being edited, the URL, or sensible defaults ----------
  const initial = (() => {
    const editShares = editing ? sharesOf(editing.id) : []
    const lastGroup = localStorage.getItem(LAST_GROUP_KEY)
    const group =
      noGroup ? null : (editing?.group_id ??
      (presetGroup && groups.some((g) => g.id === presetGroup)
        ? presetGroup
        : lastGroup && groups.some((g) => g.id === lastGroup)
          ? lastGroup
          : (groups.find((g) => g.kind === 'home')?.id ?? groups[0]?.id ?? null)))
    const with_: With = group ? { kind: 'group', id: group } : { kind: 'friends', ids: presetFriend ? [presetFriend] : [] }
    const myId = me?.id ?? ''
    // A new expense is yours alone: it is shared only when other people are picked for it.
    const participants = editing ? editShares.map((s) => s.profile_id) : [myId, ...(with_.kind === 'friends' ? with_.ids : [])]
    const amountCents = editing ? Math.round(editing.amount * 100) : 0
    const method: SplitMethod = editing?.split_method ?? 'equal'
    const values: Record<string, string> = {}
    if (editing) for (const s of editShares) values[s.profile_id] = toInputValue(method, Math.round(s.owed * 100), amountCents)
    if (editing && method === 'shares') {
      const unit = Object.values(values).map(Number).reduce((a, b) => gcd(a, b), 0)
      if (unit > 0) for (const k of Object.keys(values)) values[k] = String(Number(values[k]) / unit)
    }
    const payerAmounts: Record<string, string> = {}
    for (const s of editShares) if (s.paid > 0) payerAmounts[s.profile_id] = s.paid.toFixed(2)
    // The way it was paid starts as the one used last time.
    const lastMethod = editing ? null : localStorage.getItem(LAST_METHOD_KEY)
    const methodId = editing ? editing.payment_method_id : (lastMethod && paymentMethods.some((m) => m.id === lastMethod) ? lastMethod : (paymentMethods[0]?.id ?? null))
    return {
      with: with_,
      description: editing?.description ?? '',
      amount: editing ? String(editing.amount) : '',
      currency: editing?.currency ?? me?.default_currency ?? 'CAD',
      category: editing && !editing.is_payment ? editing.category : 'General',
      date: editing?.expense_date ?? todayISO(),
      participants,
      payerId: editing?.payer_profile_id ?? myId,
      multiPayer: editShares.filter((s) => s.paid > 0).length > 1,
      payerAmounts,
      method,
      values,
      notes: editing?.notes ?? '',
      methodId,
    }
  })()

  const [with_, setWith] = useState<With>(initial.with)
  const [description, setDescription] = useState(initial.description)
  const [amount, setAmount] = useState(initial.amount)
  const [currency, setCurrency] = useState(initial.currency)
  const [category, setCategory] = useState(initial.category)
  const [date, setDate] = useState(initial.date)
  const [participants, setParticipants] = useState<string[]>(initial.participants)
  const [payerId, setPayerId] = useState(initial.payerId)
  const [multiPayer, setMultiPayer] = useState(initial.multiPayer)
  const [payerAmounts, setPayerAmounts] = useState<Record<string, string>>(initial.payerAmounts)
  const [method, setMethod] = useState<SplitMethod>(initial.method)
  const [values, setValues] = useState<Record<string, string>>(initial.values)
  const [notes, setNotes] = useState(initial.notes)
  const [methodId, setMethodId] = useState<string | null>(initial.methodId)
  const [receipt, setReceipt] = useState<{ file: Blob; preview: string; label: string } | null>(null)
  const [dropReceipt, setDropReceipt] = useState(false)
  const [receiptBusy, setReceiptBusy] = useState(false)
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [splitOpen, setSplitOpen] = useState(false)
  const [categoryOpen, setCategoryOpen] = useState(false)
  const [notesOpen, setNotesOpen] = useState(initial.notes !== '')
  const fileInput = useRef<HTMLInputElement>(null)
  // Fields you have changed yourself are never overwritten by a suggestion.
  const touched = useRef({ category: false, amount: false, method: false })
  const autoAmount = useRef('')

  // A preview is a local link; let go of it when the photo changes or the form closes.
  useEffect(() => {
    const preview = receipt?.preview
    return () => {
      if (preview) URL.revokeObjectURL(preview)
    }
  }, [receipt])

  if (!me) return null

  const suggestions = suggestEntries(description, history, 4)
  // Once the description is exactly a known entry there is nothing left to suggest.
  const exactOnly = suggestions.length === 1 && suggestions[0]!.description.toLowerCase() === description.trim().toLowerCase()
  const showSuggestions = suggestionsOpen && suggestions.length > 0 && !exactOnly

  /** Typing a description that was used before brings back its category, amount and way of paying. */
  const onDescriptionChange = (text: string) => {
    setDescription(text)
    const last = lastEntryFor(text, history)
    if (!last) return
    // A category the household has removed is not brought back by an earlier expense.
    if (!touched.current.category && isCategory(last.category) && last.category !== category) setCategory(last.category)
    if (!touched.current.amount && (amount === '' || amount === autoAmount.current)) {
      autoAmount.current = String(last.amount)
      setAmount(autoAmount.current)
    }
    if (!touched.current.method) setMethodId(last.payment_method_id ?? methodId)
  }

  const pickSuggestion = (s: Suggestion) => {
    setDescription(s.description)
    if (!touched.current.category && isCategory(s.category)) setCategory(s.category)
    if (!touched.current.amount && (amount === '' || amount === autoAmount.current)) {
      autoAmount.current = (s.amountCents / 100).toFixed(2)
      setAmount(autoAmount.current)
    }
    if (!touched.current.method && s.payment_method_id) setMethodId(s.payment_method_id)
    setSuggestionsOpen(false)
  }

  const pickMethod = (id: string) => {
    touched.current.method = true
    const next = id === methodId ? null : id
    setMethodId(next)
    try {
      if (next) localStorage.setItem(LAST_METHOD_KEY, next)
      else localStorage.removeItem(LAST_METHOD_KEY)
    } catch {
      // Remembering the last one used is a convenience only.
    }
  }

  const onPickReceipt = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    // Clear the input so picking the same photo again still counts as a change.
    e.target.value = ''
    if (!file) return
    setReceiptBusy(true)
    setError(null)
    try {
      const shrunk = await shrinkReceipt(file)
      const label = shrunk === file ? sizeLabel(shrunk.size) : `${sizeLabel(file.size)} → ${sizeLabel(shrunk.size)}`
      setReceipt({ file: shrunk, preview: URL.createObjectURL(shrunk), label })
      setDropReceipt(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that photo')
    } finally {
      setReceiptBusy(false)
    }
  }

  const amountCents = parseMoneyInput(amount) ?? 0

  // ---- the split, recomputed as the form changes ----------------------------------------------
  const parsedValues = (): Record<string, number> => {
    const out: Record<string, number> = {}
    for (const p of participants) out[p] = method === 'exact' ? (parseMoneyInput(values[p] ?? '') ?? 0) : Number(values[p]) || 0
    return out
  }
  const payers = (): PayerShare[] =>
    multiPayer
      ? participants.map((p) => ({ profile_id: p, amount: parseMoneyInput(payerAmounts[p] ?? '') ?? 0 })).filter((p) => p.amount !== 0)
      : [{ profile_id: payerId, amount: amountCents }]
  const splitInput = () => ({ amountCents, participants, method, payers: payers(), values: parsedValues() })
  const owedPreview = computeOwed(splitInput())
  const splitProblem = validateSplit(splitInput())

  const groupId = with_.kind === 'group' ? with_.id : null
  const currentGroup = groupId ? groups.find((g) => g.id === groupId) : undefined
  // Everyone who could be included: the group's members, or you plus the chosen friends.
  const candidates = useMemo(() => {
    const base = groupId ? data.members.filter((m) => m.group_id === groupId).map((m) => m.profile_id) : [me.id, ...(with_.kind === 'friends' ? with_.ids : [])]
    return [...new Set([...base, ...participants])]
  }, [groupId, data.members, with_, participants, me.id])

  const resetSplitInputs = () => {
    setValues({})
    setPayerAmounts({})
    setMultiPayer(false)
  }

  const chooseWith = (value: string) => {
    setError(null)
    if (value === 'friends') {
      setWith({ kind: 'friends', ids: [] })
      setParticipants([me.id])
      setPayerId(me.id)
      resetSplitInputs()
      return
    }
    localStorage.setItem(LAST_GROUP_KEY, value)
    setWith({ kind: 'group', id: value })
    // Changing the group does not by itself share the expense with the group.
    setParticipants([me.id])
    setPayerId(me.id)
    resetSplitInputs()
  }

  const toggleFriend = (id: string) => {
    const ids = with_.kind === 'friends' ? with_.ids : []
    const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
    setWith({ kind: 'friends', ids: next })
    setParticipants([me.id, ...next])
    if (!next.includes(payerId) && payerId !== me.id) setPayerId(me.id)
    resetSplitInputs()
  }

  const toggleParticipant = (id: string) => {
    if (participants.includes(id)) {
      if (participants.length === 1) return
      setParticipants((list) => list.filter((x) => x !== id))
      if (payerId === id) setPayerId(me.id)
      if (participants.includes(me.id) && id === me.id && payerId === me.id) setPayerId(participants.find((x) => x !== me.id) ?? me.id)
    } else {
      setParticipants((list) => [...list, id])
    }
    setValues((v) => {
      const copy = { ...v }
      delete copy[id]
      return copy
    })
  }

  const submit = async () => {
    setError(null)
    if (amountCents <= 0) {
      setError('Enter an amount greater than zero.')
      return
    }
    const split = splitInput()
    const problem = validateSplit(split)
    if (problem) {
      setError(problem)
      setSplitOpen(true)
      return
    }
    setSaving(true)
    try {
      await saveExpense({
        id: editing?.id,
        group_id: groupId,
        description,
        amountCents,
        currency,
        category,
        date,
        participants,
        payers: split.payers,
        method,
        values: split.values,
        notes,
        payment_method_id: methodId,
        receipt: receipt?.file ?? null,
        removeReceipt: dropReceipt,
      })
      toast(editing ? 'Expense updated' : 'Expense added', 'success')
      navigate(backTo, { replace: true })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the expense')
    } finally {
      setSaving(false)
    }
  }

  const payerName = multiPayer ? 'multiple people' : payerId === me.id ? 'you' : (profileById(payerId)?.name ?? 'someone')
  const def = categoryDef(category)
  const frequent = frequentCategories(data.expenses.filter((e) => e.group_id === groupId && !e.is_payment), 6).filter((c) => c.id !== 'General')

  return (
    <>
      <PageHeader
        title={editing ? 'Edit expense' : 'Add expense'}
        onBack={() => navigate(backTo)}
        actions={
          <Button size="sm" onClick={() => void submit()} disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </Button>
        }
      />

      {error && (
        <div role="alert" className="mb-3 rounded-xl bg-rose-50 px-4 py-3 text-sm font-medium text-negative">
          {error}
        </div>
      )}

      <div className="space-y-3">
        {!editing && (
          <section className="rounded-2xl bg-surface p-4 shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
            <span className="mb-1.5 block text-sm font-medium text-gray-700">With you and</span>
            <Select aria-label="Share with" value={with_.kind === 'group' ? with_.id : 'friends'} onChange={(e) => chooseWith(e.target.value)}>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.emoji ? `${g.emoji} ` : ''}
                  {g.name}
                </option>
              ))}
              <option value="friends">Friends (no group)</option>
            </Select>
            {with_.kind === 'friends' && (
              <div className="mt-3 flex flex-wrap gap-2">
                {friendIds.map((id) => {
                  const f = profileById(id)
                  if (!f || f.archived_at) return null
                  const on = with_.ids.includes(id)
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => toggleFriend(id)}
                      className={cn(
                        'flex cursor-pointer items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm font-medium ring-1 transition-colors',
                        on ? 'bg-brand/10 text-brand-ink ring-brand/40' : 'bg-surface text-gray-600 ring-line hover:bg-gray-50',
                      )}
                    >
                      <Avatar profile={f} size="xs" />
                      {f.name}
                    </button>
                  )
                })}
                {friendIds.length === 0 && <span className="text-sm text-ink-soft">No friends yet — add one on the Accounts page, or pick a group above.</span>}
              </div>
            )}
          </section>
        )}

        <section className="rounded-2xl bg-surface p-4 shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
          <div className="flex items-start gap-3">
            <button type="button" onClick={() => setCategoryOpen(true)} aria-label={`Category: ${def.label}. Change category`} className="cursor-pointer transition-transform active:scale-95">
              <CategoryIcon category={category} size="lg" />
            </button>
            <div className="relative min-w-0 flex-1">
              <input
                value={description}
                onChange={(e) => onDescriptionChange(e.target.value)}
                onFocus={() => setSuggestionsOpen(true)}
                onBlur={() => setSuggestionsOpen(false)}
                placeholder="Enter a description"
                autoComplete="off"
                aria-label="Description"
                className="h-12 w-full border-0 bg-transparent text-[17px] font-medium placeholder:font-normal placeholder:text-gray-400 focus:outline-none focus:ring-0"
                maxLength={120}
              />
              {showSuggestions && (
                // Keeping the press from moving focus lets the input stay open while a suggestion is picked.
                <ul onMouseDown={(e) => e.preventDefault()} className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-xl bg-surface py-1 shadow-[0_8px_24px_rgba(16,24,40,0.16)] ring-1 ring-line" aria-label="Suggestions">
                  {suggestions.map((s) => (
                    <li key={s.description}>
                      <button type="button" onClick={() => pickSuggestion(s)} className="flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left hover:bg-gray-50">
                        <CategoryIcon category={s.category} size="sm" />
                        <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-gray-900">{s.description}</span>
                        <span className="shrink-0 text-xs text-ink-soft">{formatMoney(s.amountCents, currency)}</span>
                      </button>
                    </li>
                  ))}
                  <li className="flex items-center gap-1.5 px-3 pb-1 pt-2 text-[11px] text-gray-400">
                    <Sparkles size={12} /> From your earlier expenses — picking one fills in the rest
                  </li>
                </ul>
              )}
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2 border-t border-line pt-3">
            <input
              value={amount}
              onChange={(e) => {
                touched.current.amount = true
                setAmount(e.target.value)
              }}
              inputMode="decimal"
              placeholder="0.00"
              aria-label="Amount"
              className="h-14 min-w-0 flex-1 border-0 bg-transparent text-4xl font-bold tabular-nums placeholder:font-normal placeholder:text-gray-300 focus:outline-none focus:ring-0"
            />
            <Select aria-label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)} className="w-24">
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>
        </section>

        <button
          type="button"
          onClick={() => setSplitOpen(true)}
          className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-surface p-4 text-left shadow-[0_1px_2px_rgba(16,24,40,0.06)] hover:bg-gray-50"
        >
          <span className="text-[15px] text-gray-800">
            {participants.length === 1 ? (
              <>
                Paid by <span className="font-semibold">{payerName}</span> · not split
              </>
            ) : (
              <>
                Paid by <span className="font-semibold">{payerName}</span> and split <span className="font-semibold">{SPLIT_METHOD_LABELS[method]}</span>
              </>
            )}
          </span>
          <ChevronDown size={18} className="shrink-0 text-gray-400" />
        </button>

        <section className="rounded-2xl bg-surface p-4 shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-gray-700">Paid with</span>
            <Link to="/settings?section=payments" className="text-xs font-semibold text-brand-ink hover:underline">
              Manage
            </Link>
          </div>
          {paymentMethods.length === 0 ? (
            <p className="mt-2 text-sm text-ink-soft">No ways of paying yet — add one under Manage.</p>
          ) : (
            <div className="no-scrollbar -mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-1">
              {paymentMethods.map((m) => {
                const on = m.id === methodId
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => pickMethod(m.id)}
                    aria-pressed={on}
                    title={on ? 'Tap again to leave it unset' : undefined}
                    className={cn(
                      'flex shrink-0 cursor-pointer items-center gap-2 rounded-full py-1.5 pl-3 pr-4 text-sm font-medium ring-1 transition-colors',
                      on ? 'bg-gray-900 text-surface ring-gray-900' : 'bg-surface text-gray-700 ring-line hover:bg-gray-50',
                    )}
                  >
                    <span className="h-2.5 w-2.5 rounded-full ring-1 ring-surface/40" style={{ backgroundColor: m.color }} aria-hidden="true" />
                    {m.label}
                  </button>
                )
              })}
            </div>
          )}
        </section>

        <section className="space-y-3 rounded-2xl bg-surface p-4 shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
          <Field label="Date">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
          </Field>
          <div>
            <span className="mb-1.5 block text-sm font-medium text-gray-700">
              Receipt <span className="font-normal text-ink-soft">(optional)</span>
            </span>
            {receipt ? (
              <div className="flex items-center gap-3 rounded-xl bg-gray-50 p-2">
                <img src={receipt.preview} alt="Receipt preview" className="h-16 w-16 shrink-0 rounded-lg bg-surface object-cover" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">Ready to attach</div>
                  <div className="text-xs text-ink-soft">{receipt.label}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setReceipt(null)}
                  aria-label="Remove photo"
                  className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-gray-500 hover:bg-gray-200/70 hover:text-gray-800"
                >
                  <X size={18} />
                </button>
              </div>
            ) : dropReceipt || !editing?.receipt_path ? (
              <>
                <button
                  type="button"
                  onClick={() => fileInput.current?.click()}
                  disabled={receiptBusy}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 py-4 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-wait disabled:opacity-60"
                >
                  <Camera size={18} /> {receiptBusy ? 'Preparing photo…' : 'Attach a photo'}
                </button>
                <p className="mt-1.5 text-xs text-ink-soft">Photos are shrunk before they are stored — a clear, readable copy at a fraction of the size.</p>
              </>
            ) : (
              <div className="flex items-center gap-3 rounded-xl bg-gray-50 p-2">
                <ReceiptImage path={editing.receipt_path} className="h-16 w-16 shrink-0 rounded-lg bg-surface object-cover" />
                <div className="min-w-0 flex-1 text-sm font-medium">Receipt attached</div>
                <button
                  type="button"
                  onClick={() => setDropReceipt(true)}
                  className="cursor-pointer rounded-lg px-2 py-1 text-sm font-medium text-negative hover:bg-rose-50"
                >
                  Remove
                </button>
              </div>
            )}
            <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={(e) => void onPickReceipt(e)} />
          </div>
          {notesOpen ? (
            <Field label="Notes">
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Anything worth remembering" className={cn(inputClass, 'h-auto py-2.5')} />
            </Field>
          ) : (
            <button type="button" onClick={() => setNotesOpen(true)} className="flex cursor-pointer items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-gray-800">
              <Plus size={16} /> Add notes
            </button>
          )}
        </section>

        <Button full size="lg" onClick={() => void submit()} disabled={saving}>
          {saving ? 'Saving…' : editing ? 'Save changes' : 'Save expense'}
        </Button>
        {currentGroup && !editing && (
          <p className="text-center text-xs text-ink-soft">
            Filed under <span className="font-medium text-gray-700">{currentGroup.name}</span>
          </p>
        )}
      </div>

      <Sheet open={categoryOpen} onClose={() => setCategoryOpen(false)} title="Choose category">
        <div className="space-y-5">
          {frequent.length > 0 && <CategorySection title="Frequent" ids={frequent.map((c) => c.id)} value={category} onPick={(c) => { touched.current.category = true; setCategory(c); setCategoryOpen(false) }} />}
          {CATEGORY_SECTIONS.map((s) => (
            <CategorySection
              key={s.id}
              title={s.title}
              ids={pickableCategories().filter((c) => c.section === s.id).map((c) => c.id)}
              value={category}
              onPick={(c) => { touched.current.category = true; setCategory(c); setCategoryOpen(false) }}
            />
          ))}
          <Link to="/settings?section=categories" onClick={() => setCategoryOpen(false)} className="flex items-center justify-center gap-1.5 text-sm font-semibold text-brand-ink hover:underline">
            <Plus size={15} /> Add or remove categories
          </Link>
        </div>
      </Sheet>

      <SplitSheet
        open={splitOpen}
        onClose={() => setSplitOpen(false)}
        amountCents={amountCents}
        currency={currency}
        candidates={candidates}
        participants={participants}
        onToggleParticipant={toggleParticipant}
        payerId={payerId}
        onPayerId={setPayerId}
        multiPayer={multiPayer}
        onMultiPayer={setMultiPayer}
        payerAmounts={payerAmounts}
        onPayerAmounts={setPayerAmounts}
        method={method}
        onMethod={setMethod}
        values={values}
        onValues={setValues}
        owedPreview={owedPreview}
        problem={amountCents > 0 ? splitProblem : null}
      />
    </>
  )
}

function CategorySection({ title, ids, value, onPick }: { title: string; ids: string[]; value: string; onPick: (c: string) => void }) {
  if (ids.length === 0) return null
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold text-ink-soft">{title}</h3>
      <div className="grid grid-cols-4 gap-2">
        {ids.map((id) => {
          const def = categoryDef(id)
          const on = id === value
          return (
            <button
              key={id}
              type="button"
              onClick={() => onPick(id)}
              className={cn('flex cursor-pointer flex-col items-center gap-1.5 rounded-xl px-1 py-2.5 text-center transition-colors', on ? 'bg-brand/10 ring-2 ring-brand' : 'hover:bg-gray-100')}
            >
              <CategoryIcon category={id} size="sm" className={on ? 'scale-110' : ''} />
              <span className="line-clamp-2 text-[11px] leading-tight text-gray-700">{def.label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

interface SplitSheetProps {
  open: boolean
  onClose: () => void
  amountCents: number
  currency: string
  /** Everyone who could be part of the split. */
  candidates: string[]
  /** Everyone currently part of it. */
  participants: string[]
  onToggleParticipant: (id: string) => void
  payerId: string
  onPayerId: (id: string) => void
  multiPayer: boolean
  onMultiPayer: (v: boolean) => void
  payerAmounts: Record<string, string>
  onPayerAmounts: (v: Record<string, string>) => void
  method: SplitMethod
  onMethod: (m: SplitMethod) => void
  values: Record<string, string>
  onValues: (v: Record<string, string>) => void
  owedPreview: Record<string, number>
  problem: string | null
}

const CHECK = (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 6 9 17l-5-5" />
  </svg>
)

/** "Paid by … and split …" editor: who's in, who paid, and how it's divided. */
function SplitSheet(p: SplitSheetProps) {
  const { profileById, me } = useApp()
  const setPayerAmount = (id: string, v: string) => p.onPayerAmounts({ ...p.payerAmounts, [id]: v })
  const setValue = (id: string, v: string) => p.onValues({ ...p.values, [id]: v })
  const totalOwed = Object.values(p.owedPreview).reduce((s, v) => s + v, 0)
  const percentTotal = Object.values(p.values).reduce((s, v) => s + (Number(v) || 0), 0)

  return (
    <Sheet open={p.open} onClose={p.onClose} title="Who paid, and how it’s split" footer={<Button full size="lg" onClick={p.onClose}>Done</Button>}>
      <div className="space-y-5">
        <div>
          <span className="mb-1.5 block text-sm font-medium text-gray-700">Paid by</span>
          <Select
            value={p.multiPayer ? MULTIPLE : p.payerId}
            onChange={(e) => {
              if (e.target.value === MULTIPLE) {
                p.onMultiPayer(true)
                p.onPayerAmounts({ [p.payerId]: (p.amountCents / 100).toFixed(2) })
              } else {
                p.onMultiPayer(false)
                p.onPayerId(e.target.value)
              }
            }}
          >
            {p.participants.map((id) => (
              <option key={id} value={id}>
                {id === me?.id ? 'You' : profileById(id)?.name ?? 'Someone'}
              </option>
            ))}
            <option value={MULTIPLE}>Multiple people</option>
          </Select>
        </div>

        <Segmented
          value={p.method}
          onChange={p.onMethod}
          options={[
            { value: 'equal', label: 'Equal' },
            { value: 'exact', label: 'Exact' },
            { value: 'percent', label: 'Percent' },
            { value: 'shares', label: 'Shares' },
          ]}
        />

        <ul className="divide-y divide-line/70 rounded-xl ring-1 ring-line">
          {p.candidates.map((id) => {
            const profile = profileById(id)
            if (!profile) return null
            const included = p.participants.includes(id)
            const owed = p.owedPreview[id] ?? 0
            return (
              <li key={id} className={cn('flex items-center gap-3 px-3 py-2.5', !included && 'opacity-60')}>
                <button
                  type="button"
                  onClick={() => p.onToggleParticipant(id)}
                  aria-label={`${included ? 'Remove' : 'Include'} ${profile.name}`}
                  aria-pressed={included}
                  className={cn('flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-md border-2 transition-colors', included ? 'border-brand bg-brand text-white' : 'border-gray-300 bg-surface')}
                >
                  {included && CHECK}
                </button>
                <Avatar profile={profile} size="sm" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {profile.name}
                  {id === me?.id && <span className="ml-1 text-xs font-normal text-ink-soft">(you)</span>}
                </span>
                {included && (
                  <div className="flex shrink-0 items-center gap-2">
                    {p.multiPayer && (
                      <span className="flex items-center rounded-lg bg-gray-100 px-2">
                        <span className="text-xs text-gray-500">paid</span>
                        <input
                          value={p.payerAmounts[id] ?? ''}
                          onChange={(e) => setPayerAmount(id, e.target.value)}
                          inputMode="decimal"
                          placeholder="0.00"
                          aria-label={`${profile.name} paid`}
                          className="w-16 bg-transparent px-1 py-1 text-right text-sm tabular-nums focus:outline-none"
                        />
                      </span>
                    )}
                    {p.method === 'equal' ? (
                      <span className="w-20 text-right text-sm tabular-nums text-gray-600">{formatMoney(owed, p.currency)}</span>
                    ) : (
                      <span className="flex items-center rounded-lg bg-gray-100 px-2">
                        {p.method === 'exact' && <span className="text-xs text-gray-500">$</span>}
                        <input
                          value={p.values[id] ?? ''}
                          onChange={(e) => setValue(id, e.target.value)}
                          inputMode="decimal"
                          placeholder="0"
                          aria-label={`${profile.name} ${p.method}`}
                          className="w-16 bg-transparent px-1 py-1 text-right text-sm tabular-nums focus:outline-none"
                        />
                        {p.method === 'percent' && <span className="text-xs text-gray-500">%</span>}
                      </span>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>

        {p.participants.length === 1 && p.candidates.length > 1 && (
          <p className="-mt-2 text-xs leading-5 text-ink-soft">Tick someone to split this expense with them. Until then it is yours alone.</p>
        )}

        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-ink-soft">{p.method === 'percent' ? 'Percent total' : 'Owed total'}</span>
          <span className={cn('text-right font-semibold tabular-nums', p.problem ? 'text-negative' : 'text-gray-900')}>
            {p.method === 'percent' ? `${percentTotal.toFixed(2)}%` : formatMoney(totalOwed, p.currency)}
            {p.method !== 'percent' && <span className="font-normal text-ink-soft"> of {formatMoney(p.amountCents, p.currency)}</span>}
          </span>
        </div>
        {p.problem && <p className="text-sm font-medium text-negative">{p.problem}</p>}
        {p.multiPayer && <p className="text-xs text-ink-soft">The amounts people paid must add up to the total.</p>}
      </div>
    </Sheet>
  )
}
