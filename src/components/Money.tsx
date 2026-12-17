import type { ReactNode } from 'react'
import { formatMoney } from '../lib/money'

/** Signed amount: green = you get it back, red = you owe it. */
export function Money({
  cents,
  currency = 'CAD',
  showSign = true,
  muted = false,
  className = '',
  size = 'md',
}: {
  cents: number
  currency?: string
  showSign?: boolean
  muted?: boolean
  className?: string
  size?: 'sm' | 'md' | 'lg' | 'xl'
}) {
  const sizes = { sm: 'text-sm', md: 'text-base', lg: 'text-xl', xl: 'text-3xl' } as const
  const tone = cents === 0 || muted ? 'text-ink-soft' : cents > 0 ? 'text-positive' : 'text-negative'
  return (
    <span className={`tabular-nums font-semibold ${sizes[size]} ${tone} ${className}`}>
      {showSign && cents > 0 ? '+' : ''}
      {formatMoney(cents, currency)}
    </span>
  )
}

export function Pill({ children, tone = 'gray', className = '', title }: { children: ReactNode; tone?: 'gray' | 'green' | 'red' | 'blue' | 'amber' | 'violet'; className?: string; title?: string }) {
  const tones = {
    gray: 'bg-gray-100 text-gray-600',
    green: 'bg-emerald-50 text-emerald-700',
    red: 'bg-rose-50 text-rose-700',
    blue: 'bg-sky-50 text-sky-700',
    amber: 'bg-amber-50 text-amber-800',
    violet: 'bg-violet-50 text-violet-700',
  } as const
  return (
    <span title={title} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]} ${className}`}>
      {children}
    </span>
  )
}
