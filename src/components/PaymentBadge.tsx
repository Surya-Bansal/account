import type { PaymentMethod } from '../lib/types'
import { useApp } from '../lib/store/AppStore'
import { NO_METHOD } from '../lib/overview'
import { cn } from '../lib/cn'

/** A small dot in the colour of the way an expense was paid. */
export function MethodDot({ id, className = '' }: { id: string | null | undefined; className?: string }) {
  const { paymentMethodById } = useApp()
  const method = paymentMethodById(id)
  if (!method) return null
  return <span aria-hidden="true" className={cn('inline-block h-2 w-2 shrink-0 rounded-full', className)} style={{ backgroundColor: method.color }} />
}

/** "Scotiabank" / "Cash" with its dot, for expense rows and detail pages. Nothing when none was recorded. */
export function MethodBadge({ id, className = '', muted = false }: { id: string | null | undefined; className?: string; muted?: boolean }) {
  const { paymentMethodById } = useApp()
  const method: PaymentMethod | undefined = paymentMethodById(id)
  if (!id) return muted ? <span className={cn('inline-flex items-center gap-1.5 text-xs text-gray-400', className)}>{NO_METHOD}</span> : null
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-1.5 text-xs text-gray-500', className)}>
      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: method?.color ?? '#94a3b8' }} />
      <span className="truncate">{method?.label ?? 'Removed method'}</span>
    </span>
  )
}
