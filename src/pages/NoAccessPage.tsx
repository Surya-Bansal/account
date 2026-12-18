import { Lock, LogOut, RotateCw, ReceiptText } from 'lucide-react'
import { useApp } from '../lib/store/AppStore'
import { Button } from '../components/ui'

/**
 * Signed in, but not part of the household: either removed on the People page, or an account that
 * was never invited (for example one made for another app in the same Supabase project).
 */
export default function NoAccessPage({ status }: { status: 'removed' | 'none' }) {
  const { user, signOut, refresh } = useApp()
  const removed = status === 'removed'

  return (
    <div className="flex min-h-screen items-center justify-center bg-paper px-4 py-10">
      <div className="w-full max-w-sm animate-pop rounded-3xl bg-surface p-8 text-center shadow-[0_10px_40px_rgba(16,24,40,0.10)]">
        <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-3xl bg-gray-100 text-gray-500">
          <Lock size={24} />
        </span>
        <h1 className="text-2xl font-bold tracking-tight">{removed ? 'You no longer have access' : 'This account hasn’t been invited'}</h1>
        <p className="mt-2 text-sm leading-6 text-ink-soft">
          Signed in as <span className="font-medium text-gray-700">{user?.email}</span>.
        </p>
        {removed ? (
          <p className="mt-3 text-sm leading-6 text-ink-soft">
            This account was removed from the household’s Accounts. Nothing of yours was deleted — if this is a mistake, ask someone in the household to add you back on the People page.
          </p>
        ) : (
          <p className="mt-3 text-sm leading-6 text-ink-soft">
            Only people who are invited can use this household’s Accounts. Ask someone in the household to invite this e-mail on the People page, then try again.
          </p>
        )}
        <div className="mt-6 space-y-2">
          {!removed && (
            <Button full size="lg" onClick={() => void refresh()}>
              <RotateCw size={16} /> I’ve been invited — check again
            </Button>
          )}
          <Button variant={removed ? 'primary' : 'secondary'} full size="lg" onClick={() => void signOut()}>
            <LogOut size={16} /> Sign out
          </Button>
        </div>
        <p className="mt-6 flex items-center justify-center gap-1.5 text-xs text-ink-soft">
          <ReceiptText size={14} /> Accounts
        </p>
      </div>
    </div>
  )
}
