import { useState, type FormEvent } from 'react'
import { Eye, EyeOff, Lock, Mail, ReceiptText, TriangleAlert, UserRound } from 'lucide-react'
import { useApp } from '../lib/store/AppStore'
import { enterGuest } from '../lib/store/guest'
import { DEMO_PEOPLE } from '../lib/store/demoSeed'
import { Button, Field, inputClass } from '../components/ui'
import { cn } from '../lib/cn'

export default function LoginPage() {
  const { signIn, signUp } = useApp()
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setNotice(null)
    if (!email.trim() || !password) {
      setError('Enter your e-mail and password.')
      return
    }
    if (mode === 'signup' && password.length < 8) {
      setError('Use a password with at least 8 characters.')
      return
    }
    setBusy(true)
    try {
      const result = mode === 'signin' ? await signIn(email.trim(), password) : await signUp(email.trim(), password)
      if (result.error) setError(result.error)
      else if (result.needsConfirmation) setNotice('Check your inbox — click the confirmation link, then sign in here.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-paper px-4 py-10">
      <div className="w-full max-w-sm animate-pop rounded-3xl bg-surface p-8 shadow-[0_10px_40px_rgba(16,24,40,0.10)]">
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-3xl bg-brand text-white shadow-lg">
            <ReceiptText size={26} />
          </span>
          <h1 className="text-2xl font-bold tracking-tight">Accounts</h1>
          <p className="mt-1 text-sm text-ink-soft">Shared expenses, sorted.</p>
        </div>

        <div className="mb-6 grid grid-cols-2 rounded-xl bg-gray-100 p-1">
          {(['signin', 'signup'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMode(m)
                setError(null)
                setNotice(null)
              }}
              className={cn('cursor-pointer rounded-lg py-2 text-sm font-semibold transition-colors', mode === m ? 'bg-raised text-gray-900 shadow-sm' : 'text-gray-500')}
            >
              {m === 'signin' ? 'Sign in' : 'Create account'}
            </button>
          ))}
        </div>

        {notice && (
          <div role="status" className="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
            {notice}
          </div>
        )}
        {error && (
          <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl bg-rose-50 px-4 py-3 text-sm font-medium text-negative">
            <TriangleAlert size={18} className="mt-px shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={(e) => void submit(e)} className="space-y-4">
          <Field label="E-mail">
            <span className="relative block">
              <Mail size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={cn(inputClass, 'pl-11')} placeholder="you@example.com" />
            </span>
          </Field>
          <Field label="Password" hint={mode === 'signup' ? 'At least 8 characters.' : undefined}>
            <span className="relative block">
              <Lock size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={cn(inputClass, 'pl-11 pr-11')}
                placeholder="••••••••"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer rounded p-1 text-gray-400 hover:text-gray-700"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </span>
          </Field>
          <Button type="submit" full size="lg" disabled={busy}>
            {busy ? 'One moment…' : mode === 'signin' ? 'Sign in' : 'Create account'}
          </Button>
        </form>
        <p className="mt-5 text-center text-xs text-ink-soft">
          {mode === 'signup' ? 'Only e-mail addresses on the household sign-up list can create an account.' : 'Your expenses stay private to the two of you.'}
        </p>

        <div className="mt-6 border-t border-line pt-5">
          <Button variant="secondary" full size="lg" onClick={enterGuest}>
            <UserRound size={18} /> Continue as guest
          </Button>
          <p className="mt-3 text-center text-xs leading-5 text-ink-soft">Look around with sample data, as {DEMO_PEOPLE.me.name}. Nothing you do there touches an account, and it stays in this browser.</p>
        </div>
      </div>
    </div>
  )
}
