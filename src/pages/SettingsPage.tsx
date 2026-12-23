import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Archive, ArchiveRestore, ChevronRight, Database, Download, HardDrive, LogOut, Pencil, PiggyBank, Plus, RotateCcw, Search, Shapes, Tag, Trash2, Upload, Users, Wallet, X } from 'lucide-react'
import { useApp } from '../lib/store/AppStore'
import type { PaymentKind } from '../lib/types'
import { categoryDef, pickableCategories } from '../lib/categories'
import { byCategory, inMonth } from '../lib/overview'
import { unbudgetedCategories } from '../lib/budgets'
import { categorySheet, downloadWorkbook, expenseSheet, exportFileName, methodSheet } from '../lib/export'
import { formatMoney, parseMoneyInput } from '../lib/money'
import { monthKey, relativeTime, todayISO } from '../lib/dates'
import { AVATAR_PALETTE, EMOJI_CHOICES, Avatar, initials } from '../components/Avatar'
import { CategoryIcon } from '../components/CategoryIcon'
import { MethodDot } from '../components/PaymentBadge'
import { AppearanceSwitch } from '../components/Appearance'
import { BackupsSheet } from '../components/BackupsSheet'
import { CategoriesSheet } from '../components/CategoriesSheet'
import { Button, Card, Field, PageHeader, Segmented, Select, Sheet, inputClass } from '../components/ui'
import { cn } from '../lib/cn'

const METHOD_COLORS = ['#64748b', '#dc2626', '#ea580c', '#f59e0b', '#16a34a', '#0d9488', '#0284c7', '#2563eb', '#7c3aed', '#db2777']
const KIND_LABEL: Record<PaymentKind, string> = { cash: 'Cash', card: 'Card' }

export default function SettingsPage() {
  const { me, user, mode, guest, data, backups, signOut, resetDemo, updateMyProfile, toast, sharesOf } = useApp()
  const [params] = useSearchParams()
  // Links from the Overview can ask for one of the managers to open straight away.
  const section = params.get('section')
  const [editOpen, setEditOpen] = useState(false)
  const [paymentsOpen, setPaymentsOpen] = useState(section === 'payments')
  const [budgetsOpen, setBudgetsOpen] = useState(section === 'budgets')
  const [backupsOpen, setBackupsOpen] = useState(section === 'backups')
  const [categoriesOpen, setCategoriesOpen] = useState(section === 'categories')
  const [exporting, setExporting] = useState(false)
  if (!me) return null
  const removedCategories = data.categories.filter((c) => c.archived_at).length

  const exportExcel = async () => {
    setExporting(true)
    try {
      const live = data.expenses.filter((e) => !e.deleted_at)
      await downloadWorkbook(
        [
          { name: 'Expenses', rows: expenseSheet(live, sharesOf, new Map(data.profiles.map((p) => [p.id, p.name])), new Map(data.groups.map((g) => [g.id, g.name])), new Map(data.paymentMethods.map((m) => [m.id, m.label])), me.id) },
          { name: 'By category', rows: categorySheet(live) },
          { name: 'By way of paying', rows: methodSheet(live, data.paymentMethods) },
        ],
        exportFileName(todayISO()),
      )
      toast('Excel file saved to your downloads', 'success')
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not create the Excel file', 'error')
    } finally {
      setExporting(false)
    }
  }

  return (
    <>
      <PageHeader title="Settings" />

      <Card className="flex items-center gap-4 p-5">
        <Avatar profile={me} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-lg font-bold">{me.name}</div>
          <div className="truncate text-sm text-ink-soft">{mode === 'demo' ? (guest ? 'Guest · sample data' : 'Demo profile') : (user?.email ?? me.email ?? 'Household member')}</div>
        </div>
        <Button variant="secondary" size="sm" onClick={() => setEditOpen(true)}>
          <Pencil size={15} /> Edit
        </Button>
      </Card>

      <section className="mt-4 rounded-2xl bg-surface p-5 shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
        <h2 className="text-base font-semibold">Appearance</h2>
        <AppearanceSwitch className="mt-3" />
        <p className="mt-2 text-xs text-ink-soft">Your choice is remembered on this device. System follows its dark mode setting.</p>
      </section>

      <div className="mt-4 overflow-hidden rounded-2xl bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
        <Row to="/people" icon={<Users size={20} />} title="People and sign-in" text="Invite someone to sign in, or remove them from the household" badge={data.profiles.filter((p) => !p.archived_at).length || undefined} />
        <Row icon={<HardDrive size={20} />} title="Backups" text={backups[0] ? `Newest copy ${relativeTime(backups[0].created_at)}` : 'No copy yet'} onClick={() => setBackupsOpen(true)} badge={backups.length || undefined} />
        <Row icon={<Shapes size={20} />} title="Categories" text={removedCategories ? `${pickableCategories().length} in the picker · ${removedCategories} removed` : 'Add your own, or remove ones you don’t use'} onClick={() => setCategoriesOpen(true)} />
        <Row icon={<Wallet size={20} />} title="Ways of paying" text="Cash, Scotiabank, PC and the rest — rename, hide or add one" onClick={() => setPaymentsOpen(true)} />
        <Row icon={<PiggyBank size={20} />} title="Budgets" text={data.budgets.length ? `${data.budgets.length} monthly budget${data.budgets.length === 1 ? '' : 's'}` : 'Set a monthly limit per category'} onClick={() => setBudgetsOpen(true)} />
        <Row to="/import" icon={<Upload size={20} />} title="Import" text="A CSV export of expenses, or a bank statement" />
        <Row to="/rules" icon={<Tag size={20} />} title="Merchant rules" text={`${data.rules.length} learned name${data.rules.length === 1 ? '' : 's'} from statements`} badge={data.rules.length || undefined} />
        <Row to="/search" icon={<Search size={20} />} title="Search and filters" text="Find any expense by name, category, amount or date" />
        <Row icon={<Download size={20} />} title="Export to Excel" text="Three sheets: expenses, by category, by way of paying" onClick={() => void exportExcel()} disabled={exporting} badge={data.expenses.length || undefined}>
          {exporting && <span className="text-xs text-ink-soft">Preparing…</span>}
        </Row>
      </div>

      {mode === 'demo' ? (
        guest ? (
          <section className="mt-4 rounded-2xl bg-amber-50 p-5">
            <h3 className="font-semibold text-amber-900">Guest</h3>
            <p className="mt-1 text-sm text-amber-800">You are looking around with sample data. What you change stays in this browser and never touches an account.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => { resetDemo(); toast('Sample data reset', 'success') }}>
                <RotateCcw size={15} /> Reset sample data
              </Button>
              <Button variant="secondary" size="sm" onClick={() => void signOut()}>
                <LogOut size={15} /> Sign out
              </Button>
            </div>
          </section>
        ) : (
          <section className="mt-4 rounded-2xl bg-amber-50 p-5">
            <h3 className="font-semibold text-amber-900">Demo mode</h3>
            <p className="mt-1 text-sm text-amber-800">No Supabase project is configured, so this sample data lives only in this browser. Connect Supabase (see the README) and your real expenses will sync between you.</p>
            <Button variant="secondary" size="sm" className="mt-3" onClick={() => { resetDemo(); toast('Demo data reset', 'success') }}>
              <RotateCcw size={15} /> Reset demo data
            </Button>
          </section>
        )
      ) : (
        <>
          <p className="mt-4 flex items-center gap-2 px-1 text-xs text-ink-soft">
            <Database size={14} /> Synced with Supabase — changes appear on the other person’s screen within a moment.
          </p>
          <Button variant="secondary" full className="mt-3" onClick={() => void signOut()}>
            <LogOut size={16} /> Sign out
          </Button>
        </>
      )}

      <p className="mt-6 text-center text-xs text-ink-soft">Accounts · Made for Surya &amp; Sahi</p>

      <EditProfileSheet open={editOpen} onClose={() => setEditOpen(false)} onSave={async (patch) => { await updateMyProfile(patch); toast('Profile updated', 'success') }} />
      <PaymentMethodsSheet open={paymentsOpen} onClose={() => setPaymentsOpen(false)} />
      <BudgetsSheet open={budgetsOpen} onClose={() => setBudgetsOpen(false)} />
      <BackupsSheet open={backupsOpen} onClose={() => setBackupsOpen(false)} />
      <CategoriesSheet open={categoriesOpen} onClose={() => setCategoriesOpen(false)} />
    </>
  )
}

function Row({ to, icon, title, text, badge, onClick, disabled, children }: { to?: string; icon: ReactNode; title: string; text: string; badge?: number; onClick?: () => void; disabled?: boolean; children?: ReactNode }) {
  const body = (
    <>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand-ink">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        <span className="block truncate text-xs text-ink-soft">{text}</span>
      </span>
      {children}
      {badge !== undefined && <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-600">{badge}</span>}
      <ChevronRight size={18} className="text-gray-400" />
    </>
  )
  const className = 'flex w-full cursor-pointer items-center gap-4 border-b border-line/70 px-5 py-4 text-left transition-colors last:border-0 hover:bg-gray-50 disabled:cursor-wait disabled:opacity-60'
  if (to) {
    return (
      <Link to={to} className={className}>
        {body}
      </Link>
    )
  }
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={className}>
      {body}
    </button>
  )
}

function EditProfileSheet({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: (patch: { name: string; avatar_color: string; avatar_emoji: string | null }) => Promise<void> }) {
  const { me } = useApp()
  const [name, setName] = useState(me?.name ?? '')
  const [color, setColor] = useState(me?.avatar_color ?? AVATAR_PALETTE[0]!)
  const [emoji, setEmoji] = useState<string | null>(me?.avatar_emoji ?? null)
  const [busy, setBusy] = useState(false)

  // Start from the current profile every time the sheet opens.
  useEffect(() => {
    if (!open) return
    setName(me?.name ?? '')
    setColor(me?.avatar_color ?? AVATAR_PALETTE[0]!)
    setEmoji(me?.avatar_emoji ?? null)
  }, [open, me])

  const preview = { name: name || '?', avatar_color: color, avatar_emoji: emoji }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Edit profile"
      footer={
        <Button
          full
          size="lg"
          disabled={busy || !name.trim()}
          onClick={async () => {
            setBusy(true)
            try {
              await onSave({ name: name.trim(), avatar_color: color, avatar_emoji: emoji })
              onClose()
            } finally {
              setBusy(false)
            }
          }}
        >
          {busy ? 'Saving…' : 'Save'}
        </Button>
      }
    >
      <div className="space-y-5">
        <div className="flex justify-center">
          <Avatar profile={preview} size="xl" />
        </div>
        <Field label="Name">
          <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} maxLength={40} />
        </Field>
        <div>
          <span className="mb-1.5 block text-sm font-medium text-gray-700">Colour</span>
          <div className="flex flex-wrap gap-2">
            {AVATAR_PALETTE.map((c) => (
              <button key={c} type="button" aria-label={`Use colour ${c}`} onClick={() => setColor(c)} className={cn('h-9 w-9 cursor-pointer rounded-full transition-transform hover:scale-110', color === c && 'ring-2 ring-gray-900 ring-offset-2')} style={{ backgroundColor: c }} />
            ))}
          </div>
        </div>
        <div>
          <span className="mb-1.5 block text-sm font-medium text-gray-700">Emoji <span className="font-normal text-ink-soft">(optional — otherwise your initials)</span></span>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => setEmoji(null)} className={cn('flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-gray-100 text-xs font-bold text-gray-500', emoji === null && 'ring-2 ring-gray-900 ring-offset-2')}>
              {initials(name || '?')}
            </button>
            {EMOJI_CHOICES.map((e) => (
              <button key={e} type="button" onClick={() => setEmoji(e)} className={cn('flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-gray-100 text-lg', emoji === e && 'ring-2 ring-gray-900 ring-offset-2')}>
                {e}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Sheet>
  )
}

/** The ways of paying offered on "Add expense": the six that come with the app, plus anything added. */
function PaymentMethodsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { paymentMethods, data, savePaymentMethod, archivePaymentMethod, restorePaymentMethod, toast } = useApp()
  const [editing, setEditing] = useState<string | 'new' | null>(null)
  const hidden = data.paymentMethods.filter((m) => m.archived_at)

  const run = async (work: () => Promise<void>, done: string) => {
    await work()
    toast(done, 'success')
  }

  return (
    <Sheet open={open} onClose={onClose} title="Ways of paying">
      {editing === null ? (
        <div className="space-y-4">
          <ul className="divide-y divide-line/70 rounded-xl ring-1 ring-line">
            {paymentMethods.map((m) => (
              <li key={m.id} className="flex items-center gap-3 px-3 py-2.5">
                <MethodDot id={m.id} className="h-3 w-3" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{m.label}</span>
                  <span className="block text-xs text-ink-soft">{KIND_LABEL[m.kind]}</span>
                </span>
                <button type="button" onClick={() => setEditing(m.id)} aria-label={`Edit ${m.label}`} className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-800">
                  <Pencil size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => void run(() => archivePaymentMethod(m.id), `“${m.label}” hidden`)}
                  aria-label={`Hide ${m.label}`}
                  disabled={paymentMethods.length <= 1}
                  title={paymentMethods.length <= 1 ? 'At least one way of paying has to stay' : 'Hide from the pick list'}
                  className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Archive size={16} />
                </button>
              </li>
            ))}
          </ul>
          <Button variant="secondary" full onClick={() => setEditing('new')}>
            <Plus size={16} /> Add a way of paying
          </Button>
          {hidden.length > 0 && (
            <div>
              <h3 className="mb-2 text-sm font-semibold text-ink-soft">Hidden</h3>
              <ul className="divide-y divide-line/70 rounded-xl ring-1 ring-line">
                {hidden.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 px-3 py-2.5">
                    <MethodDot id={m.id} className="h-3 w-3" />
                    <span className="min-w-0 flex-1 truncate text-gray-500">{m.label}</span>
                    <button type="button" onClick={() => void run(() => restorePaymentMethod(m.id), `“${m.label}” shown again`)} className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-brand-ink hover:bg-brand/5">
                      <ArchiveRestore size={15} /> Show again
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-xs text-ink-soft">Expenses keep the way they were paid even after it is hidden.</p>
        </div>
      ) : (
        <PaymentMethodForm
          existing={editing === 'new' ? null : (paymentMethods.find((m) => m.id === editing) ?? null)}
          onCancel={() => setEditing(null)}
          onSave={async (input) => {
            await run(() => savePaymentMethod(input), editing === 'new' ? `“${input.label}” added` : 'Updated')
            setEditing(null)
          }}
        />
      )}
    </Sheet>
  )
}

const DEFAULT_COLOR = METHOD_COLORS[5]!

function PaymentMethodForm({ existing, onCancel, onSave }: { existing: { id: string; label: string; kind: PaymentKind; color: string } | null; onCancel: () => void; onSave: (input: { id?: string; label: string; kind: PaymentKind; color: string }) => Promise<void> }) {
  const [label, setLabel] = useState(existing?.label ?? '')
  const [kind, setKind] = useState<PaymentKind>(existing?.kind ?? 'card')
  const [color, setColor] = useState(existing?.color ?? DEFAULT_COLOR)
  const [busy, setBusy] = useState(false)

  return (
    <div className="space-y-5">
      <Field label="Name" hint="As it will read on an expense, e.g. “Costco CIBC”.">
        <input autoFocus value={label} onChange={(e) => setLabel(e.target.value)} maxLength={30} placeholder="e.g. Costco CIBC" className={inputClass} />
      </Field>
      <div>
        <span className="mb-1.5 block text-sm font-medium text-gray-700">Type</span>
        <Segmented value={kind} onChange={setKind} options={[{ value: 'cash', label: 'Cash' }, { value: 'card', label: 'Card or bank' }]} />
      </div>
      <div>
        <span className="mb-1.5 block text-sm font-medium text-gray-700">Colour</span>
        <div className="flex flex-wrap gap-2">
          {METHOD_COLORS.map((c) => (
            <button key={c} type="button" aria-label={`Use colour ${c}`} onClick={() => setColor(c)} className={cn('h-9 w-9 cursor-pointer rounded-full transition-transform hover:scale-110', color === c && 'ring-2 ring-gray-900 ring-offset-2')} style={{ backgroundColor: c }} />
          ))}
        </div>
      </div>
      <div className="flex gap-2">
        <Button variant="secondary" full onClick={onCancel}>
          <X size={16} /> Cancel
        </Button>
        <Button
          full
          disabled={busy || !label.trim()}
          onClick={async () => {
            setBusy(true)
            try {
              await onSave({ id: existing?.id, label: label.trim(), kind, color })
            } finally {
              setBusy(false)
            }
          }}
        >
          {busy ? 'Saving…' : existing ? 'Save changes' : 'Add'}
        </Button>
      </div>
    </div>
  )
}

/** Monthly limits per category. The Overview shows how the month is tracking against them. */
function BudgetsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, budgets, saveBudget, deleteBudget, me, toast } = useApp()
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [newCategory, setNewCategory] = useState('')
  const [newAmount, setNewAmount] = useState('')
  const currency = me?.default_currency ?? 'CAD'

  const thisMonth = inMonth(
    data.expenses.filter((e) => !e.is_payment),
    monthKey(todayISO()),
  )
  const spent = (category: string) => thisMonth.filter((e) => e.category === category).reduce((s, e) => s + Math.round(e.amount * 100), 0)
  const sorted = useMemo(() => [...budgets].sort((a, b) => a.category.localeCompare(b.category)), [budgets])
  const candidates = useMemo(() => {
    const used = byCategory(data.expenses.filter((e) => !e.is_payment)).map((c) => c.id)
    return unbudgetedCategories(budgets, used, pickableCategories().filter((c) => c.id !== 'General').map((c) => c.id))
  }, [data.expenses, budgets, data.categories])
  const pick = candidates[0] ?? ''

  const save = async (category: string, text: string) => {
    const cents = parseMoneyInput(text)
    if (cents === null || cents <= 0) {
      toast('Enter an amount greater than zero', 'error')
      return
    }
    await saveBudget(category, cents / 100)
    setDrafts((d) => {
      const copy = { ...d }
      delete copy[category]
      return copy
    })
    toast(`Budget for ${category} saved`, 'success')
  }

  return (
    <Sheet open={open} onClose={onClose} title="Budgets">
      <div className="space-y-5">
        {sorted.length === 0 && <p className="text-sm text-ink-soft">No budgets yet. Pick a category and a monthly limit — the Overview will show how you are tracking.</p>}
        <ul className="space-y-3">
          {sorted.map((b) => {
            const draft = drafts[b.category] ?? b.monthly_amount.toFixed(2)
            const changed = (parseMoneyInput(draft) ?? 0) !== Math.round(b.monthly_amount * 100)
            return (
              <li key={b.category} className="rounded-xl p-3 ring-1 ring-line">
                <div className="flex items-center gap-3">
                  <CategoryIcon category={b.category} size="sm" />
                  <span className="min-w-0 flex-1 truncate font-medium">{categoryDef(b.category).label}</span>
                  <span className="text-xs text-ink-soft">{formatMoney(spent(b.category), currency)} this month</span>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <span className="shrink-0 text-xs text-ink-soft">Limit per month</span>
                  <input value={draft} onChange={(e) => setDrafts((d) => ({ ...d, [b.category]: e.target.value }))} inputMode="decimal" aria-label={`Monthly limit for ${b.category}`} className={cn(inputClass, 'h-10 w-28 text-right')} />
                  {changed ? (
                    <Button size="sm" onClick={() => void save(b.category, draft)}>
                      Save
                    </Button>
                  ) : (
                    <button type="button" onClick={() => void (async () => { await deleteBudget(b.category); toast(`Budget for ${b.category} removed`, 'info') })} aria-label={`Remove budget for ${b.category}`} className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-gray-500 hover:bg-rose-50 hover:text-negative">
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>

        {candidates.length > 0 && (
          <div className="rounded-xl bg-gray-50 p-3">
            <span className="mb-2 block text-sm font-semibold">Add a budget</span>
            <div className="space-y-2">
              <Select aria-label="Category" value={newCategory || pick} onChange={(e) => setNewCategory(e.target.value)}>
                {candidates.map((c) => (
                  <option key={c} value={c}>
                    {categoryDef(c).label}
                  </option>
                ))}
              </Select>
              <div className="flex gap-2">
                <input value={newAmount} onChange={(e) => setNewAmount(e.target.value)} inputMode="decimal" placeholder="0.00" aria-label="Monthly limit" className={inputClass} />
                <Button
                  className="shrink-0"
                  disabled={!newAmount.trim()}
                  onClick={() => void (async () => {
                    const category = newCategory || pick
                    await save(category, newAmount)
                    setNewAmount('')
                    setNewCategory('')
                  })()}
                >
                  Add
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  )
}
