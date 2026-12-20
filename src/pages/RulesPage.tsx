import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { EyeOff, Tag, Trash2 } from 'lucide-react'
import { useApp } from '../lib/store/AppStore'
import type { MerchantRule } from '../lib/types'
import { pickableCategories } from '../lib/categories'
import { CategoryIcon } from '../components/CategoryIcon'
import { Button, EmptyState, Field, PageHeader, Select, Sheet, inputClass } from '../components/ui'

/** The names learned from statements, e.g. "COSTCO WHOLESALE" → Costco run · Groceries · Home. */
export default function RulesPage() {
  const { data, saveRule, deleteRule, toast } = useApp()
  const [editing, setEditing] = useState<MerchantRule | null>(null)
  const navigate = useNavigate()
  const active = data.rules.filter((r) => !r.ignore)
  const skipped = data.rules.filter((r) => r.ignore)

  const remove = async (r: MerchantRule) => {
    await deleteRule(r.id)
    toast(`Rule for “${r.description}” deleted`, 'info')
  }

  return (
    <>
      <PageHeader title="Merchant rules" subtitle={`${data.rules.length} learned from your statements`} onBack={() => navigate('/settings')} />

      {data.rules.length === 0 ? (
        <EmptyState
          icon={<Tag size={26} />}
          title="No rules yet"
          text="When you confirm a name while importing a bank statement it is remembered here, so the next import files it automatically."
        />
      ) : (
        <>
          <RuleList title="Filed automatically" rules={active} groups={data.groups} onEdit={setEditing} onDelete={remove} />
          <RuleList title="Always skipped" rules={skipped} groups={data.groups} onEdit={setEditing} onDelete={remove} />
        </>
      )}

      <RuleSheet
        rule={editing}
        onClose={() => setEditing(null)}
        onSave={async (rule) => {
          await saveRule(rule)
          toast('Rule saved', 'success')
          setEditing(null)
        }}
      />
    </>
  )
}

function RuleList({
  title,
  rules,
  groups,
  onEdit,
  onDelete,
}: {
  title: string
  rules: MerchantRule[]
  groups: { id: string; name: string }[]
  onEdit: (r: MerchantRule) => void
  onDelete: (r: MerchantRule) => Promise<void>
}) {
  if (rules.length === 0) return null
  return (
    <section className="mb-5">
      <h2 className="mb-2 px-1 text-sm font-semibold text-ink-soft">{title}</h2>
      <ul className="divide-y divide-line/70 overflow-hidden rounded-2xl bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
        {rules.map((r) => {
          const group = groups.find((g) => g.id === r.group_id)
          return (
            <li key={r.id} className="flex items-center gap-3 px-4 py-3">
              {r.ignore ? (
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-500">
                  <EyeOff size={18} />
                </span>
              ) : (
                <CategoryIcon category={r.category} />
              )}
              <button type="button" onClick={() => onEdit(r)} className="min-w-0 flex-1 cursor-pointer text-left">
                <div className="truncate font-medium">{r.ignore ? 'Skip' : r.description}</div>
                <div className="truncate text-xs text-ink-soft">
                  <span className="font-mono">{r.match_names[0] ?? r.key}</span>
                  {!r.ignore && (r.category || group) && ` → ${[r.category, group?.name].filter(Boolean).join(' · ')}`}
                  {` · used ${r.use_count}×`}
                </div>
              </button>
              <button type="button" onClick={() => void onDelete(r)} aria-label={`Delete rule for ${r.description}`} className="cursor-pointer rounded-lg p-2 text-gray-400 hover:bg-rose-50 hover:text-negative">
                <Trash2 size={16} />
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function RuleSheet({ rule, onClose, onSave }: { rule: MerchantRule | null; onClose: () => void; onSave: (r: MerchantRule) => Promise<void> }) {
  const { data } = useApp()
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('')
  const [groupId, setGroupId] = useState('')
  const [skip, setSkip] = useState(false)
  const groups = data.groups.filter((g) => !g.archived_at)

  // Start from the rule's current values each time one is opened.
  useEffect(() => {
    if (!rule) return
    setDescription(rule.description)
    setCategory(rule.category ?? '')
    setGroupId(rule.group_id ?? '')
    setSkip(rule.ignore)
  }, [rule])

  return (
    <Sheet
      open={!!rule}
      onClose={onClose}
      title="Edit rule"
      footer={
        <Button
          full
          size="lg"
          disabled={!rule || !description.trim()}
          onClick={() => {
            if (!rule) return
            void onSave({
              ...rule,
              description: description.trim(),
              category: skip ? null : category || null,
              group_id: skip ? null : groupId || null,
              ignore: skip,
              updated_at: new Date().toISOString(),
            })
          }}
        >
          Save rule
        </Button>
      }
    >
      {rule && (
        <div className="space-y-4">
          <p className="rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-700">
            Applies to statement lines that look like <span className="font-mono font-semibold">{rule.match_names[0] ?? rule.key}</span>
            {rule.match_names.length > 1 && ` and ${rule.match_names.length - 1} more`}.
          </p>
          <label className="flex cursor-pointer items-start gap-3">
            <input type="checkbox" checked={skip} onChange={(e) => setSkip(e.target.checked)} className="mt-0.5 h-5 w-5 cursor-pointer accent-brand" />
            <span className="text-sm font-medium">Always skip these lines — transfers, card payments, fees</span>
          </label>
          {!skip && (
            <>
              <Field label="Expense description">
                <input value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} />
              </Field>
              <Field label="Category">
                <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="">No category</option>
                  {/* The rule may point at a category that has been removed since. */}
                  {category && !pickableCategories().some((c) => c.id === category) && <option value={category}>{category}</option>}
                  {pickableCategories().map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Group">
                <Select value={groupId} onChange={(e) => setGroupId(e.target.value)}>
                  <option value="">No group</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </>
          )}
        </div>
      )}
    </Sheet>
  )
}
