import { useState } from 'react'
import { Archive, ArchiveRestore, Pencil, Plus } from 'lucide-react'
import { useApp } from '../lib/store/AppStore'
import {
  ALWAYS_THERE,
  CATEGORY_COLORS,
  CATEGORY_ICON_LABELS,
  CATEGORY_ICONS,
  CATEGORY_NAME_MAX,
  CATEGORY_SECTIONS,
  categoryDef,
  categoryNameProblem,
  pickableCategories,
  type CategoryDef,
  type CategoryIconName,
} from '../lib/categories'
import { formatMoney, toCents } from '../lib/money'
import { cn } from '../lib/cn'
import { CategoryIcon } from './CategoryIcon'
import { Button, Field, Sheet, inputClass } from './ui'

type Editing = { kind: 'new' } | { kind: 'edit'; name: string }

/** What the form shows so far. */
interface Draft {
  name: string
  color: string
  icon: CategoryIconName
}

const EMPTY_DRAFT: Draft = { name: '', color: CATEGORY_COLORS[0]!, icon: 'Tag' }

/**
 * The categories offered on "Add expense": the app's own, plus whatever the household adds.
 * One can be taken out of the picker and added back; expenses keep the category they were given.
 */
export function CategoriesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { saveCategory, toast } = useApp()
  const [editing, setEditing] = useState<Editing | null>(null)
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const existing = editing?.kind === 'edit' ? (categoryDef(editing.name) ?? null) : null
  // The name is only judged once something has been typed, so the field does not start out red.
  const problem = !existing && draft.name.trim() ? categoryNameProblem(draft.name) : null

  const edit = (next: Editing, initial: Draft) => {
    setError(null)
    setDraft(initial)
    setEditing(next)
  }
  // From the form, the close button, Escape and a tap outside all lead back to the list.
  const back = () => {
    setError(null)
    setEditing(null)
  }

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      const name = draft.name.trim()
      // False means the store refused it and has already said why.
      if (!(await saveCategory({ name, color: draft.color, icon: draft.icon, keep: existing?.id }))) return
      toast(existing ? 'Updated' : `“${name}” added`, 'success')
      back()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That didn’t work')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={editing ? back : onClose}
      title="Categories"
      scrollKey={editing?.kind ?? 'list'}
      footer={
        editing && (
          <div className="flex gap-2">
            <Button variant="secondary" full onClick={back}>
              Cancel
            </Button>
            <Button full disabled={busy || !!problem || !draft.name.trim()} onClick={() => void save()}>
              {busy ? 'Saving…' : existing ? 'Save changes' : 'Add'}
            </Button>
          </div>
        )
      }
    >
      {editing ? (
        <CategoryFields existing={existing} draft={draft} problem={problem} error={error} onChange={setDraft} />
      ) : (
        <CategoryList
          onNew={() => edit({ kind: 'new' }, EMPTY_DRAFT)}
          onChangeLook={(c) => edit({ kind: 'edit', name: c.id }, { name: c.id, color: c.color, icon: c.icon })}
        />
      )}
    </Sheet>
  )
}

/** Every category that can be picked, in its group — and the ones that were removed, to add back. */
function CategoryList({ onNew, onChangeLook }: { onNew: () => void; onChangeLook: (category: CategoryDef) => void }) {
  const { data, me, removeCategory, restoreCategory, toast } = useApp()
  /** The category about to be removed, asked to confirm. */
  const [removing, setRemoving] = useState<string | null>(null)
  const currency = me?.default_currency ?? 'CAD'

  const live = data.expenses.filter((e) => !e.is_payment && !e.deleted_at)
  const usage = (name: string) => live.filter((e) => e.category === name).length
  const budget = (name: string) => data.budgets.find((b) => b.category === name)
  const removed = data.categories.filter((c) => c.archived_at).map((c) => c.name)

  // The store has already said why, when the answer is no; then only the confirmation folds away.
  const run = async (work: () => Promise<boolean>, done: string) => {
    if (await work()) toast(done, 'success')
    setRemoving(null)
  }

  const list = pickableCategories()

  return (
    <div className="space-y-4">
      <ul className="divide-y divide-line/70 overflow-hidden rounded-xl ring-1 ring-line">
        {CATEGORY_SECTIONS.map((section) => {
          const items = list.filter((c) => c.section === section.id)
          if (items.length === 0) return null
          return [
            <li key={section.id} className="bg-gray-50 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-ink-soft">
              {section.title}
            </li>,
            ...items.map((c) => {
              const mine = categoryDef(c.id).section === 'mine'
              const used = usage(c.id)
              const limit = budget(c.id)
              if (removing === c.id) {
                return (
                  <li key={c.id} className="bg-rose-50 p-3">
                    <p className="font-semibold text-gray-900">Remove “{c.label}”?</p>
                    <p className="mt-1 text-sm leading-6 text-ink-soft">
                      It leaves the category picker, and imports stop filing things under it.{' '}
                      {used ? `The ${used} expense${used === 1 ? '' : 's'} that use${used === 1 ? 's' : ''} it keep it.` : 'Nothing uses it yet.'}
                      {limit ? ` Its monthly budget of ${formatMoney(toCents(limit.monthly_amount), currency)} is removed as well.` : ''}
                    </p>
                    <div className="mt-3 flex gap-2">
                      <Button variant="danger-solid" full onClick={() => void run(() => removeCategory(c.id), `“${c.label}” removed`)}>
                        Remove
                      </Button>
                      <Button variant="secondary" full onClick={() => setRemoving(null)}>
                        Cancel
                      </Button>
                    </div>
                  </li>
                )
              }
              return (
                <li key={c.id} className="flex items-center gap-3 px-3 py-2.5">
                  <CategoryIcon category={c.id} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{c.label}</span>
                    <span className="block truncate text-xs text-ink-soft">
                      {used ? `${used} expense${used === 1 ? '' : 's'}` : 'Not used yet'}
                      {limit ? ` · budget ${formatMoney(toCents(limit.monthly_amount), currency)}` : ''}
                    </span>
                  </span>
                  {mine && (
                    <button type="button" onClick={() => onChangeLook(c)} aria-label={`Change the colour or icon of ${c.label}`} className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-800">
                      <Pencil size={16} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setRemoving(c.id)}
                    aria-label={`Remove ${c.label}`}
                    disabled={c.id === ALWAYS_THERE}
                    title={c.id === ALWAYS_THERE ? 'Expenses without a category land here, so it always stays' : 'Take it out of the picker'}
                    className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-800 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Archive size={16} />
                  </button>
                </li>
              )
            }),
          ]
        })}
      </ul>
      <Button variant="secondary" full onClick={onNew}>
        <Plus size={16} /> Add a category
      </Button>
      {removed.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-semibold text-ink-soft">Removed</h3>
          <ul className="divide-y divide-line/70 overflow-hidden rounded-xl ring-1 ring-line">
            {removed.map((name) => (
              <li key={name} className="flex items-center gap-3 px-3 py-2.5">
                <CategoryIcon category={name} size="sm" className="opacity-60" />
                <span className="min-w-0 flex-1 truncate text-gray-500">{categoryDef(name).label}</span>
                <button type="button" onClick={() => void run(() => restoreCategory(name), `“${categoryDef(name).label}” added back`)} className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-brand-ink hover:bg-brand/5">
                  <ArchiveRestore size={15} /> Add back
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-xs leading-5 text-ink-soft">Expenses keep the category they were given, even after it is removed.</p>
    </div>
  )
}

/** The form above the sheet's buttons: a preview, a name (for a new one), a colour and an icon. */
function CategoryFields({
  existing,
  draft,
  problem,
  error,
  onChange,
}: {
  existing: CategoryDef | null
  draft: Draft
  problem: string | null
  error: string | null
  onChange: (draft: Draft) => void
}) {
  return (
    <div className="space-y-5">
      <div className="flex justify-center">
        <CategoryIcon icon={draft.icon} color={draft.color} size="lg" />
      </div>
      {existing ? (
        <p className="text-center text-sm text-ink-soft">
          Colour and icon for <span className="font-medium text-gray-800">{existing.label}</span>.
        </p>
      ) : (
        <Field label="Name" hint="As it will read on an expense, e.g. “Coffee” or “Daycare”.">
          <input autoFocus value={draft.name} onChange={(e) => onChange({ ...draft, name: e.target.value })} maxLength={CATEGORY_NAME_MAX} placeholder="e.g. Coffee" className={inputClass} />
        </Field>
      )}
      {(problem || error) && (
        <p role="alert" className="text-sm font-medium text-negative">
          {problem ?? error}
        </p>
      )}
      <div>
        <span className="mb-1.5 block text-sm font-medium text-gray-700">Colour</span>
        <div className="flex flex-wrap gap-2">
          {CATEGORY_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Use colour ${c}`}
              aria-pressed={draft.color === c}
              onClick={() => onChange({ ...draft, color: c })}
              className={cn('h-9 w-9 cursor-pointer rounded-full transition-transform hover:scale-110', draft.color === c && 'ring-2 ring-gray-900 ring-offset-2')}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </div>
      <div>
        <span className="mb-1.5 block text-sm font-medium text-gray-700">Icon</span>
        <div className="flex flex-wrap gap-1.5">
          {CATEGORY_ICONS.map((i) => (
            <button
              key={i}
              type="button"
              onClick={() => onChange({ ...draft, icon: i })}
              aria-label={`Use the ${CATEGORY_ICON_LABELS[i]} icon`}
              title={CATEGORY_ICON_LABELS[i]}
              aria-pressed={draft.icon === i}
              className={cn('flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl transition-transform hover:scale-110', draft.icon === i && 'ring-2 ring-gray-900 ring-offset-2')}
            >
              <CategoryIcon icon={i} color={draft.icon === i ? draft.color : '#94a3b8'} size="sm" />
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
