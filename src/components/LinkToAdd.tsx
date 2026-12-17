import { Plus } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

/** The round "+" button in the middle of the phone's tab bar. */
export function LinkToAdd({ to }: { to: string }) {
  const navigate = useNavigate()
  return (
    <button
      type="button"
      onClick={() => navigate(to)}
      aria-label="Add expense"
      className="-mt-7 flex h-14 w-14 cursor-pointer items-center justify-center rounded-full bg-brand text-white shadow-[0_8px_20px_rgba(79,70,229,0.4)] ring-4 ring-paper transition-transform active:scale-95"
    >
      <Plus size={28} />
    </button>
  )
}
