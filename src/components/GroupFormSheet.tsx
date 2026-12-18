import { useEffect, useState } from 'react'
import { useApp } from '../lib/store/AppStore'
import type { Group } from '../lib/types'
import { AVATAR_PALETTE, Avatar, initials } from './Avatar'
import { Button, Field, Sheet, inputClass } from './ui'
import { cn } from '../lib/cn'

export const GROUP_EMOJIS = ['🏠', '✈️', '🏔️', '🏖️', '🎉', '🍜', '🛒', '🎬', '⚽', '🎮', '🚗', '🛋️', '💡', '🍕']

const KIND_DEFAULT: Record<Group['kind'], { emoji: string; color: string }> = {
  home: { emoji: '🏠', color: '#6366f1' },
  trip: { emoji: '✈️', color: '#0ea5e9' },
  other: { emoji: '🎉', color: '#f59e0b' },
}

/** Round badge for a group: its emoji, or initials, on the group's colour. */
export function GroupAvatar({ group, size = 'md', className = '' }: { group: Pick<Group, 'name' | 'emoji' | 'color'>; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const sizes = { sm: 'h-8 w-8 text-sm rounded-lg', md: 'h-11 w-11 text-xl rounded-xl', lg: 'h-16 w-16 text-3xl rounded-2xl' } as const
  return (
    <span
      className={cn('inline-flex shrink-0 select-none items-center justify-center font-bold text-white shadow-[inset_0_-2px_0_rgba(0,0,0,0.10)]', sizes[size], className)}
      style={{ backgroundColor: group.color || '#64748b' }}
      aria-hidden="true"
    >
      {group.emoji ? <span className="leading-none">{group.emoji}</span> : <span className="text-sm">{initials(group.name)}</span>}
    </span>
  )
}

/** Create or edit a group: name, kind, look, and who is in it. */
export function GroupFormSheet({ open, onClose, group }: { open: boolean; onClose: () => void; group?: Group }) {
  const { data, me, saveGroup, toast } = useApp()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [kind, setKind] = useState<Group['kind']>('home')
  const [emoji, setEmoji] = useState<string | null>(KIND_DEFAULT.home.emoji)
  const [color, setColor] = useState<string | null>(KIND_DEFAULT.home.color)
  const [memberIds, setMemberIds] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  const people = data.profiles.filter((p) => !p.archived_at).sort((a, b) => (a.id === me?.id ? -1 : b.id === me?.id ? 1 : a.name.localeCompare(b.name)))

  useEffect(() => {
    if (!open) return
    const members = group ? data.members.filter((m) => m.group_id === group.id).map((m) => m.profile_id) : me ? [me.id] : []
    setName(group?.name ?? '')
    setDescription(group?.description ?? '')
    setKind(group?.kind ?? 'home')
    setEmoji(group?.emoji ?? KIND_DEFAULT.home.emoji)
    setColor(group?.color ?? KIND_DEFAULT.home.color)
    setMemberIds(members)
  }, [open, group, data.members, me])

  const pickKind = (k: Group['kind']) => {
    setKind(k)
    setEmoji((e) => e ?? KIND_DEFAULT[k].emoji)
    setColor((c) => c ?? KIND_DEFAULT[k].color)
  }

  const toggle = (id: string) => setMemberIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))

  const submit = async () => {
    if (!name.trim()) return
    setBusy(true)
    try {
      await saveGroup({ id: group?.id, name, description, kind, emoji, color, memberIds })
      toast(group ? 'Group updated' : 'Group created', 'success')
      onClose()
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save the group', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={group ? 'Edit group' : 'New group'}
      footer={
        <Button full size="lg" disabled={busy || !name.trim()} onClick={() => void submit()}>
          {busy ? 'Saving…' : group ? 'Save changes' : 'Create group'}
        </Button>
      }
    >
      <div className="space-y-5">
        <Field label="Name">
          <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} placeholder="e.g. Home expenses, Paris trip" maxLength={60} />
        </Field>
        <Field label="Description" hint="Optional.">
          <input value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} placeholder="What is this group for?" maxLength={120} />
        </Field>
        <div>
          <span className="mb-1.5 block text-sm font-medium text-gray-700">Type</span>
          <div className="grid grid-cols-3 gap-2">
            {(['home', 'trip', 'other'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => pickKind(k)}
                className={cn('cursor-pointer rounded-xl px-3 py-2.5 text-sm font-semibold ring-1 transition-colors', kind === k ? 'bg-brand/10 text-brand-ink ring-brand/40' : 'bg-surface text-gray-600 ring-line hover:bg-gray-50')}
              >
                {k === 'home' ? '🏠 Home' : k === 'trip' ? '✈️ Trip' : '🎉 Other'}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className="mb-1.5 block text-sm font-medium text-gray-700">Icon</span>
          <div className="flex flex-wrap gap-1.5">
            {GROUP_EMOJIS.map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => setEmoji(e)}
                aria-label={`Use ${e}`}
                className={cn('flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl bg-gray-100 text-xl', emoji === e && 'ring-2 ring-gray-900 ring-offset-2')}
              >
                {e}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className="mb-1.5 block text-sm font-medium text-gray-700">Colour</span>
          <div className="flex flex-wrap gap-2">
            {AVATAR_PALETTE.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Use colour ${c}`}
                onClick={() => setColor(c)}
                className={cn('h-9 w-9 cursor-pointer rounded-full transition-transform hover:scale-110', color === c && 'ring-2 ring-gray-900 ring-offset-2')}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </div>
        <div>
          <span className="mb-1.5 block text-sm font-medium text-gray-700">Members</span>
          <ul className="divide-y divide-line/70 rounded-xl ring-1 ring-line">
            {people.map((p) => {
              const isMe = p.id === me?.id
              const checked = memberIds.includes(p.id)
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    disabled={isMe}
                    onClick={() => toggle(p.id)}
                    className={cn('flex w-full cursor-pointer items-center gap-3 px-3.5 py-2.5 text-left transition-colors', !isMe && 'hover:bg-gray-50', isMe && 'cursor-default')}
                  >
                    <Avatar profile={p} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-[15px] font-medium">
                      {p.name}
                      {isMe && <span className="ml-1 text-xs font-normal text-ink-soft">(you)</span>}
                    </span>
                    <span
                      className={cn(
                        'flex h-6 w-6 items-center justify-center rounded-md border-2 transition-colors',
                        checked ? 'border-brand bg-brand text-white' : 'border-gray-300 bg-surface',
                        !isMe && !checked && p.user_id === null && 'border-dashed',
                      )}
                    >
                      {checked && (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M20 6 9 17l-5-5" />
                        </svg>
                      )}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          <p className="mt-1.5 text-xs text-ink-soft">Tip: add someone as a friend first (Friends tab) to include them here.</p>
        </div>
      </div>
    </Sheet>
  )
}
