import type { Profile } from '../lib/types'

const PALETTE = ['#3b82f6', '#ec4899', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4', '#ef4444', '#84cc16', '#f97316', '#14b8a6']

export const AVATAR_PALETTE = PALETTE

export const EMOJI_CHOICES = ['😊', '😎', '🦊', '🐼', '🦁', '🐸', '🐙', '🦄', '🌻', '🍕', '☕', '🧋', '🎮', '🎧', '📚', '🌱']

export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('')
}

const SIZES = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-14 w-14 text-lg',
  xl: 'h-20 w-20 text-2xl',
} as const

/** Coloured circle with the person's emoji or initials. */
export function Avatar({ profile, size = 'md', className = '' }: { profile: Pick<Profile, 'name' | 'avatar_color' | 'avatar_emoji'>; size?: keyof typeof SIZES; className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-white shadow-[inset_0_-2px_0_rgba(0,0,0,0.12)] ${SIZES[size]} ${className}`}
      style={{ backgroundColor: profile.avatar_color || PALETTE[0] }}
      aria-hidden="true"
    >
      {profile.avatar_emoji ? <span className="leading-none">{profile.avatar_emoji}</span> : initials(profile.name)}
    </span>
  )
}

/** Overlapping avatars for group cards and member lists. */
export function AvatarStack({ profiles, size = 'sm', max = 4 }: { profiles: Pick<Profile, 'name' | 'avatar_color' | 'avatar_emoji'>[]; size?: keyof typeof SIZES; max?: number }) {
  const shown = profiles.slice(0, max)
  return (
    <span className="flex items-center">
      {shown.map((p, i) => (
        <span key={p.name + i} className={i === 0 ? '' : '-ml-2'} style={{ zIndex: shown.length - i }}>
          <Avatar profile={p} size={size} className="ring-2 ring-surface" />
        </span>
      ))}
      {profiles.length > max && (
        <span className="-ml-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-gray-200 text-xs font-semibold text-gray-600 ring-2 ring-surface">
          +{profiles.length - max}
        </span>
      )}
    </span>
  )
}
