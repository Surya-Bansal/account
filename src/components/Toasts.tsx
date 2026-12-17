import { CheckCircle2, Info, TriangleAlert, X } from 'lucide-react'
import { useApp } from '../lib/store/AppStore'

/** Brief messages at the top of the screen. */
export function Toasts() {
  const { toasts, dismissToast } = useApp()
  if (toasts.length === 0) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-4">
      {toasts.map((t) => {
        const Icon = t.kind === 'success' ? CheckCircle2 : t.kind === 'error' ? TriangleAlert : Info
        const tone = t.kind === 'success' ? 'bg-emerald-600' : t.kind === 'error' ? 'bg-rose-600' : 'bg-gray-900'
        return (
          <div key={t.id} role="status" className={`pointer-events-auto flex max-w-md animate-pop items-start gap-3 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-xl ${tone}`}>
            <Icon size={18} className="mt-px shrink-0" />
            <span className="min-w-0 flex-1">{t.message}</span>
            <button type="button" onClick={() => dismissToast(t.id)} aria-label="Dismiss" className="-mr-1 -mt-0.5 rounded p-0.5 opacity-70 hover:opacity-100">
              <X size={16} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
