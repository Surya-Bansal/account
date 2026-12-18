import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArchiveRestore, ChevronRight, MailCheck, Send, ShieldCheck, UserPlus, Users } from 'lucide-react'
import { useApp } from '../lib/store/AppStore'
import type { Profile } from '../lib/types'
import { counterpartBalances } from '../lib/scopes'
import { formatMoney } from '../lib/money'
import { dayKey, formatDate } from '../lib/dates'
import { STATUS_LABEL, emailKey, peopleRows, type PersonRow, type PersonStatus } from '../lib/people'
import { Avatar } from '../components/Avatar'
import { Pill } from '../components/Money'
import { Button, Card, EmptyState, Field, PageHeader, Sheet, inputClass } from '../components/ui'

const STATUS_TONE: Record<PersonStatus, 'blue' | 'green' | 'amber' | 'gray'> = { you: 'blue', member: 'green', invited: 'amber', friend: 'gray', removed: 'gray' }

/**
 * Who is in the household and who may sign in. Inviting puts an e-mail on the sign-up list; removing
 * takes someone off it and out of every group, while everything they paid or owe is kept.
 */
export default function PeoplePage() {
  const { data, me, sharesOf, toast, restorePerson } = useApp()
  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviting, setInviting] = useState<Profile | null>(null)
  const [openKey, setOpenKey] = useState<string | null>(null)

  const people = useMemo(() => (me ? peopleRows(data, me.id) : []), [data, me])
  const removed = useMemo(() => data.profiles.filter((p) => p.archived_at).sort((a, b) => ((a.archived_at ?? '') < (b.archived_at ?? '') ? 1 : -1)), [data.profiles])
  const balances = useMemo(() => (me ? counterpartBalances(data, me.id, sharesOf) : new Map<string, number>()), [data, me, sharesOf])
  const currency = me?.default_currency ?? 'CAD'
  if (!me) return null

  const balanceText = (profileId: string): string => {
    const cents = balances.get(profileId) ?? 0
    return cents === 0 ? 'settled up' : cents > 0 ? `you’re owed ${formatMoney(cents, currency)}` : `you owe ${formatMoney(Math.abs(cents), currency)}`
  }
  const subline = (row: PersonRow): string => {
    const id = row.profile?.id
    if (id && id !== me.id) return [row.email, balanceText(id)].filter(Boolean).join(' · ')
    return row.email ?? (row.status === 'friend' ? 'No e-mail yet' : '')
  }
  const openInvite = (friend: Profile | null) => {
    setInviting(friend)
    setInviteOpen(true)
  }

  return (
    <>
      <PageHeader
        title="People"
        subtitle="Who is in the household, and who can sign in"
        actions={
          <Button size="sm" aria-label="Invite someone" onClick={() => openInvite(null)}>
            <UserPlus size={16} /> <span className="hidden sm:inline">Invite someone</span>
          </Button>
        }
      />

      <Card className="flex items-start gap-4 p-5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand-ink">
          <ShieldCheck size={20} />
        </span>
        <div className="min-w-0 text-sm leading-6">
          <p>
            <span className="font-semibold">Invite</span> someone and they can create a sign-in with their e-mail. <span className="font-semibold">Remove</span> someone and they can no longer sign in or see this household’s expenses —
            nothing they paid or owe is deleted.
          </p>
        </div>
      </Card>

      <section className="mt-6" aria-label="In the household">
        <h2 className="mb-2 px-1 text-sm font-semibold text-ink-soft">
          {people.length} {people.length === 1 ? 'person' : 'people'}
        </h2>
        {people.length === 0 ? (
          <EmptyState icon={<Users size={28} />} title="Just you so far" text="Invite your partner, family or a roommate to keep the household’s accounts together." action={<Button onClick={() => openInvite(null)}><UserPlus size={16} /> Invite someone</Button>} />
        ) : (
          <ul className="divide-y divide-line/70 overflow-hidden rounded-2xl bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
            {people.map((row) => (
              <li key={row.key}>
                <button type="button" onClick={() => setOpenKey(row.key)} className="flex w-full cursor-pointer items-center gap-4 px-4 py-4 text-left transition-colors hover:bg-gray-50">
                  <Avatar profile={row} size="lg" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-[17px] font-semibold">{row.name}</span>
                      <Pill tone={STATUS_TONE[row.status]}>{row.status === 'you' ? 'You' : row.status === 'member' ? 'Signs in' : row.status === 'invited' ? 'Invited' : 'Friend'}</Pill>
                    </span>
                    {subline(row) && <span className="mt-0.5 block truncate text-xs text-ink-soft">{subline(row)}</span>}
                  </span>
                  <ChevronRight size={18} className="shrink-0 text-gray-400" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {removed.length > 0 && (
        <section className="mt-6" aria-label="Removed">
          <h2 className="mb-2 px-1 text-sm font-semibold text-ink-soft">Removed</h2>
          <ul className="divide-y divide-line/70 overflow-hidden rounded-2xl bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
            {removed.map((p) => (
              <li key={p.id} className="flex items-center gap-4 px-4 py-3">
                <Avatar profile={p} size="md" className="opacity-60" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-gray-500">{p.name}</span>
                  <span className="block text-xs text-ink-soft">removed {formatDate(dayKey(p.archived_at ?? ''))}</span>
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    void restorePerson(p.id).then((ok) => {
                      if (ok) toast(`${p.name} added back`, 'success')
                    })
                  }
                >
                  <ArchiveRestore size={15} /> Add back
                </Button>
              </li>
            ))}
          </ul>
          <p className="mt-2 px-1 text-xs text-ink-soft">Adding someone back does not put them back in their groups.</p>
        </section>
      )}

      <InviteSheet open={inviteOpen} onClose={() => setInviteOpen(false)} friend={inviting} />
      {openKey && (
        <PersonSheet
          personKey={openKey}
          onClose={() => setOpenKey(null)}
          onInvite={(friend) => {
            setOpenKey(null)
            openInvite(friend)
          }}
        />
      )}
    </>
  )
}

/** Everything about one person, with what can be done for them. */
function PersonSheet({ personKey, onClose, onInvite }: { personKey: string; onClose: () => void; onInvite: (friend: Profile) => void }) {
  const { me, data, sharesOf, toast, cancelInvite, removePerson, restorePerson } = useApp()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const row = useMemo(() => (me ? peopleRows(data, me.id).find((r) => r.key === personKey) ?? null : null), [data, me, personKey])
  const profile = row?.profile ?? data.profiles.find((p) => p.id === personKey) ?? null
  const removedProfile = !row && profile?.archived_at ? profile : null
  const currency = me?.default_currency ?? 'CAD'

  const groups = useMemo(
    () => (profile ? data.groups.filter((g) => !g.archived_at && data.members.some((m) => m.group_id === g.id && m.profile_id === profile.id)).map((g) => g.name) : []),
    [data.groups, data.members, profile],
  )
  const balance = useMemo(() => {
    if (!me || !profile || profile.id === me.id) return null
    return counterpartBalances(data, me.id, sharesOf).get(profile.id) ?? 0
  }, [data, me, sharesOf, profile])

  if (!row && !removedProfile) return null
  const shown = row ?? { name: removedProfile!.name, email: removedProfile!.email, avatar_color: removedProfile!.avatar_color, avatar_emoji: removedProfile!.avatar_emoji, status: 'removed' as const }
  const status = shown.status

  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true)
    try {
      const ok = await work()
      if (ok === false) return
      toast(done, 'success')
      onClose()
    } catch (e) {
      toast(e instanceof Error ? e.message : 'That didn’t work', 'error')
    } finally {
      setBusy(false)
    }
  }

  const facts =
    profile && status !== 'removed' ? (
      <dl className="space-y-3 rounded-xl bg-gray-50 p-4 text-sm">
        {shown.email && (
          <div className="flex gap-3">
            <dt className="w-20 shrink-0 text-ink-soft">E-mail</dt>
            <dd className="min-w-0 break-all font-medium">{shown.email}</dd>
          </div>
        )}
        <div className="flex gap-3">
          <dt className="w-20 shrink-0 text-ink-soft">Groups</dt>
          <dd className="min-w-0 font-medium">{groups.length ? groups.join(', ') : 'None'}</dd>
        </div>
        {balance !== null && (
          <div className="flex gap-3">
            <dt className="w-20 shrink-0 text-ink-soft">Between you</dt>
            <dd className={balance === 0 ? 'font-medium' : balance > 0 ? 'font-semibold text-positive' : 'font-semibold text-negative'}>
              {balance === 0 ? 'settled up' : balance > 0 ? `they owe you ${formatMoney(balance, currency)}` : `you owe them ${formatMoney(Math.abs(balance), currency)}`}
            </dd>
          </div>
        )}
      </dl>
    ) : null

  return (
    <Sheet open onClose={onClose} title={shown.name}>
      <div className="space-y-5">
        <div className="flex items-center gap-4">
          <Avatar profile={shown} size="xl" />
          <div className="min-w-0">
            <div className="text-lg font-bold">{shown.name}</div>
            <div className="mt-0.5 text-sm text-ink-soft">{STATUS_LABEL[status]}</div>
          </div>
        </div>

        {facts}

        {status === 'you' && (
          <p className="text-sm leading-6 text-ink-soft">
            This is you. Your name and photo can be changed in <Link to="/settings" className="font-medium text-brand-ink hover:underline">Settings</Link>. To leave the household, ask another member to remove you here.
          </p>
        )}

        {status === 'member' && !confirming && (
          <>
            <p className="text-sm leading-6 text-ink-soft">They sign in with their own password and see everything you see.</p>
            <Button variant="danger" full disabled={busy} onClick={() => setConfirming(true)}>
              Remove from household
            </Button>
          </>
        )}

        {status === 'invited' && !confirming && (
          <>
            <p className="text-sm leading-6 text-ink-soft">They can create an account on the sign-in page with this e-mail. Nothing is sent to them — let them know.</p>
            <div className="space-y-2">
              <Button variant="secondary" full disabled={busy} onClick={() => void run(() => cancelInvite(profile?.id ?? null, shown.email), `Invitation for ${shown.name} cancelled`)}>
                Cancel invitation
              </Button>
              {profile && (
                <Button variant="danger" full disabled={busy} onClick={() => setConfirming(true)}>
                  Remove from household
                </Button>
              )}
            </div>
          </>
        )}

        {status === 'friend' && profile && !confirming && (
          <>
            <p className="text-sm leading-6 text-ink-soft">You track expenses with them here, without them signing in. Invite them if they should use the app themselves.</p>
            <div className="space-y-2">
              <Button full disabled={busy} onClick={() => onInvite(profile)}>
                <Send size={16} /> Invite to sign in
              </Button>
              <Button variant="danger" full disabled={busy} onClick={() => setConfirming(true)}>
                Remove from household
              </Button>
            </div>
          </>
        )}

        {status === 'removed' && removedProfile && (
          <>
            <p className="text-sm leading-6 text-ink-soft">
              Removed on {formatDate(dayKey(removedProfile.archived_at ?? ''))}. Their expenses and balances are kept.
              {removedProfile.user_id ? ' Adding them back lets them sign in again with their existing account.' : ''}
            </p>
            <Button full disabled={busy} onClick={() => void run(() => restorePerson(removedProfile.id), `${shown.name} added back`)}>
              <ArchiveRestore size={16} /> Add back
            </Button>
          </>
        )}

        {confirming && (
          <div className="space-y-3 rounded-xl bg-rose-50 p-4">
            <p className="font-semibold text-gray-900">Remove {shown.name}?</p>
            <p className="text-sm leading-6 text-ink-soft">
              {status === 'member'
                ? 'They will no longer be able to sign in or see this household’s expenses, and they leave every group. Their expenses and balances stay.'
                : 'They leave the sign-up list and every group. Their expenses and balances stay.'}
            </p>
            <div className="space-y-2">
              <Button variant="danger-solid" full disabled={busy} onClick={() => void run(() => removePerson(profile!.id), `${shown.name} removed`)}>
                {busy ? 'Removing…' : 'Yes, remove them'}
              </Button>
              <Button variant="secondary" full disabled={busy} onClick={() => setConfirming(false)}>
                Keep them
              </Button>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  )
}

function InviteSheet({ open, onClose, friend }: { open: boolean; onClose: () => void; friend: Profile | null }) {
  const { inviteMember, toast } = useApp()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Start from the friend (or from nothing) every time the sheet opens.
  useEffect(() => {
    if (!open) return
    setName(friend?.name ?? '')
    setEmail(friend?.email ?? '')
    setError(null)
  }, [open, friend])

  const submit = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const person = await inviteMember({ name, email, profileId: friend?.id })
      if (!person) return
      toast(`${person.name} can now sign up with ${emailKey(person.email)}`, 'success')
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t add the invitation')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={friend ? `Invite ${friend.name}` : 'Invite someone'}
      footer={
        <Button full size="lg" disabled={busy || !name.trim() || !email.trim()} onClick={() => void submit()}>
          {busy ? 'Adding…' : 'Invite'}
        </Button>
      }
    >
      <div className="space-y-5">
        <p className="rounded-xl bg-sky-50 p-3 text-sm leading-6 text-sky-800">
          <MailCheck size={18} className="mb-1" />
          They create their own account on the sign-in page with this e-mail. Nothing is sent automatically — tell them to open <span className="font-medium">{window.location.host || 'the app'}</span> and choose{' '}
          <span className="font-medium">Create account</span>.
        </p>
        <Field label="Name" hint={friend ? undefined : 'As they should appear on expenses.'}>
          <input value={name} onChange={(e) => setName(e.target.value)} readOnly={!!friend} maxLength={40} placeholder="e.g. Sam" className={friend ? readOnlyClass : inputClass} />
        </Field>
        <Field label="E-mail" error={error} hint="This is the address they will sign in with. It can’t be changed once they have signed up.">
          <input type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void submit()} placeholder="they@example.com" className={inputClass} />
        </Field>
      </div>
    </Sheet>
  )
}

/** A friend's name is already known, so it is shown but not editable. */
const readOnlyClass = `${inputClass} cursor-default bg-gray-50 text-gray-500 ring-gray-200`
