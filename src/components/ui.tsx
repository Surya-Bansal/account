import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'
import { ChevronDown, X } from 'lucide-react'
import { cn } from '../lib/cn'

/** Bottom sheet on phones, centred dialog on larger screens. */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  scrollKey,
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
  /** The body scrolls back to the top whenever this changes, as when a list that was scrolled down gives way to a form. */
  scrollKey?: unknown
}) {
  const body = useRef<HTMLDivElement>(null)

  useEffect(() => {
    body.current?.scrollTo(0, 0)
  }, [scrollKey])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined}>
      <button type="button" aria-label="Close" className="absolute inset-0 animate-fade-in cursor-default bg-black/60" onClick={onClose} />
      <div className="relative flex max-h-[92dvh] w-full max-w-lg animate-sheet-up flex-col rounded-t-3xl bg-surface shadow-2xl sm:max-h-[86vh] sm:animate-pop sm:rounded-3xl">
        <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-gray-200 sm:hidden" />
        <div className="flex items-center justify-between gap-4 px-5 pb-2 pt-3">
          <h2 className="min-w-0 truncate text-lg font-semibold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-800"
          >
            <X size={18} />
          </button>
        </div>
        <div ref={body} className="scroll-thin overflow-y-auto px-5 pb-6">{children}</div>
        {footer && <div className="safe-bottom border-t border-line bg-surface px-5 py-3">{footer}</div>}
      </div>
    </div>
  )
}

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'danger-solid'

export function Button({
  variant = 'primary',
  size = 'md',
  full,
  className,
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: 'sm' | 'md' | 'lg'; full?: boolean }) {
  const variants: Record<ButtonVariant, string> = {
    primary: 'bg-brand text-white hover:bg-brand-dark disabled:hover:bg-brand shadow-sm',
    secondary: 'bg-surface text-gray-800 ring-1 ring-line hover:bg-gray-50',
    outline: 'bg-transparent text-brand-ink ring-1 ring-brand/40 hover:bg-brand/5',
    ghost: 'bg-transparent text-gray-600 hover:bg-gray-100 hover:text-gray-900',
    danger: 'bg-rose-50 text-negative hover:bg-rose-100',
    'danger-solid': 'bg-rose-600 text-white hover:bg-rose-700 shadow-sm',
  }
  const sizes = { sm: 'h-9 px-3 text-sm', md: 'h-11 px-4 text-[15px]', lg: 'h-12 px-6 text-base' } as const
  return (
    <button
      type={type}
      className={cn(
        'inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl font-semibold transition-colors duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50',
        variants[variant],
        sizes[size],
        full && 'w-full',
        className,
      )}
      {...props}
    />
  )
}

export function Card({ children, className = '', onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  return (
    <div onClick={onClick} className={cn('rounded-2xl bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.06),0_1px_3px_rgba(16,24,40,0.08)]', onClick && 'cursor-pointer transition-shadow hover:shadow-md', className)}>
      {children}
    </div>
  )
}

export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="scroll-thin flex gap-1 overflow-x-auto rounded-xl bg-gray-100 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cn('flex-1 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold transition-colors', value === o.value ? 'bg-raised text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string | null; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-gray-700">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-sm text-negative">{error}</span> : hint ? <span className="mt-1 block text-xs text-ink-soft">{hint}</span> : null}
    </label>
  )
}

export const inputClass =
  'h-11 w-full rounded-xl border-0 bg-surface px-3.5 text-[15px] text-gray-900 ring-1 ring-line placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-brand/60'

export function PageHeader({ title, subtitle, onBack, actions }: { title: ReactNode; subtitle?: ReactNode; onBack?: () => void; actions?: ReactNode }) {
  return (
    <header className="mb-4 flex items-center gap-3">
      {onBack && (
        <button type="button" onClick={onBack} aria-label="Back" className="-ml-2 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-gray-600 hover:bg-gray-200/70">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <div className="truncate text-sm text-ink-soft">{subtitle}</div>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  )
}

export function EmptyState({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-line bg-surface/60 px-6 py-12 text-center">
      <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand/10 text-brand-ink">{icon}</div>
      <h3 className="text-base font-semibold">{title}</h3>
      <p className="mt-1 max-w-xs text-sm text-ink-soft">{text}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

/** Native select with a consistent chevron. */
export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className={cn('relative block', className)}>
      <select
        {...props}
        className="h-11 w-full cursor-pointer appearance-none truncate rounded-xl border-0 bg-surface pl-3.5 pr-10 text-[15px] text-gray-900 ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-brand/60"
      >
        {children}
      </select>
      <ChevronDown size={16} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-500" />
    </span>
  )
}
