import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../lib/store/AppStore'
import { AVATAR_PALETTE, EMOJI_CHOICES, Avatar, initials } from '../components/Avatar'
import { Button, Card, Field, inputClass } from '../components/ui'
import { cn } from '../lib/cn'

/** Shown once when an account can sign in but has no profile yet. */
export default function SetupProfilePage() {
  const { user, claimProfile, toast } = useApp()
  const navigate = useNavigate()
  const [name, setName] = useState(user?.email.split('@')[0] ?? '')
  const [color, setColor] = useState(AVATAR_PALETTE[0]!)
  const [emoji, setEmoji] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (!name.trim()) return
    setBusy(true)
    try {
      await claimProfile(name.trim(), color, emoji)
      toast('Welcome — your profile is ready.', 'success')
      navigate('/')
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not create your profile', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-paper px-4 py-10">
      <Card className="w-full max-w-sm animate-pop p-8">
        <h1 className="text-2xl font-bold tracking-tight">Set up your profile</h1>
        <p className="mt-1 text-sm text-ink-soft">
          Signed in as <span className="font-medium text-gray-700">{user?.email}</span>. Choose how you appear to the rest of the household.
        </p>
        <div className="mt-6 flex justify-center">
          <Avatar profile={{ name: name || '?', avatar_color: color, avatar_emoji: emoji }} size="xl" />
        </div>
        <div className="mt-6 space-y-5">
          <Field label="Your name">
            <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} placeholder="e.g. Surya" maxLength={40} />
          </Field>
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
            <span className="mb-1.5 block text-sm font-medium text-gray-700">Emoji <span className="font-normal text-ink-soft">(optional — otherwise your initials, {initials(name || '?')})</span></span>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setEmoji(null)}
                className={cn('flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-gray-100 text-xs font-bold text-gray-500', emoji === null && 'ring-2 ring-gray-900 ring-offset-2')}
              >
                {initials(name || '?')}
              </button>
              {EMOJI_CHOICES.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => setEmoji(e)}
                  className={cn('flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-gray-100 text-lg', emoji === e && 'ring-2 ring-gray-900 ring-offset-2')}
                >
                  {e}
                </button>
              ))}
            </div>
          </div>
          <Button full size="lg" disabled={busy || !name.trim()} onClick={() => void submit()}>
            {busy ? 'Saving…' : 'Continue'}
          </Button>
        </div>
      </Card>
    </div>
  )
}
