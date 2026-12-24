import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArchiveRestore, ChevronRight, MailCheck, Send, ShieldCheck, UserPlus, Users, Wallet } from 'lucide-react'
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
 * Who is in the household and who may sign in. Someone can be added for expenses only — a name,
 * no e-mail, no sign-in — or invited, which puts an e-mail on the sign-up list. Removing takes
 * someone off it and out of every group, while everything they paid or owe is kept.
 */
export default function PeoplePage() {
  const { data, me, sharesOf, toast, restorePerson, addFriend, mode } = useApp()
  const [addOpen, setAddOpen] = useState(false)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviting, setInviting] = useState<Profile | null>(null)
  const [openKey, setOpenKey] = useState<string | null>(null)
  // No account can be made with sample data, so nobody can be invited to sign in there.
  const canInvite = mode !== 'demo'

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
    const parts = [row.email, id && id !== me.id ? balanceText(id) : null].filter(Boolean)
    if (parts.length > 0) return parts.join(' · ')
    return row.status === 'friend' ? 'No e-mail, no sign-in' : ''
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
          <Button size="sm" aria-label="Add a person" onClick={() => setAddOpen(true)}>
            <UserPlus size={16} /> <span className="hidden sm:inline">Add person</span>
          </Button>
        }
      />

      <Card className="flex items-start gap-4 p-5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand-ink">
          <ShieldCheck size={20} />
        </span>
        <div className="min-w-0 text-sm leading-6">
          <p>
            <span className="font-semibold">Add</span> someone for expenses only — just a name, no e-mail and no sign-in
            {canInvite ? (
              <>
                {' '}
                — or <span className="font-semibold">invite</span> them to sign in.
              </>
            ) : (
              '. Inviting people to sign in is not available with sample data.'
            )}{' '}
            <span className="font-semibold">Remove</span> someone and they can no longer sign in or see this household’s expenses; nothing they paid or owe is deleted.
          </p>
        </div>
      </Card>

      <section className="mt-6" aria-label="In the household">
        <h2 className="mb-2 px-1 text-sm font-semibold text-ink-soft">
          {people.length} {people.length === 1 ? 'person' : 'people'}
        </h2>
        {people.length === 0 ? (
          <EmptyState icon={<Users size={28} />} title="Just you so far" text="Add your partner, family or a roommate to keep the household’s accounts together." action={<Button onClick={() => setAddOpen(true)}><UserPlus size={16} /> Add a person</Button>} />
        ) : (
          <ul className="divide-y divide-line/70 overflow-hidden rounded-2xl bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
            {people.map((row) => (
              <li key={row.key}>
                <button type="button" onClick={() => setOpenKey(row.key)} className="flex w-full cursor-pointer items-center gap-4 px-4 py-4 text-left transition-colors hover:bg-gray-50">
                  <Avatar profile={row} size="lg" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-[17px] font-semibold">{row.name}</span>
                      <Pill tone={STATUS_TONE[row.status]}>{row.status === 'you' ? 'You' : row.status === 'member' ? 'Signs in' : row.status === 'invited' ? 'Invited' : 'Expenses only'}</Pill>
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

      <AddPersonSheet
        open={addOpen}
        canInvite={canInvite}
        onClose={() => setAddOpen(false)}
        onInvite={() => {
          setAddOpen(false)
          openInvite(null)
        }}
        onAdd={async (name) => {
          const added = await addFriend(name)
          if (added) toast(`${added.name} added for expenses only`, 'success')
          return added !== null
        }}
      />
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
  const { me, data, sharesOf, toast, cancelInvite, removePerson, restorePerson, mode } = useApp()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const canInvite = mode !== 'demo'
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
            <p className="text-sm leading-6 text-ink-soft">
              {canInvite ? 'You track expenses with them here, without them signing in. Invite them if they should use the app themselves.' : 'You track expenses with them here, without them signing in.'}
            </p>
            <div className="space-y-2">
              <Button full disabled={busy || !canInvite} onClick={() => onInvite(profile)}>
                <Send size={16} /> Invite to sign in
              </Button>
              {!canInvite && <p className="text-center text-xs text-ink-soft">Not available with sample data</p>}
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

/**
 * Adding someone starts with one question: can they sign in, or are they only here for expenses?
 * The first opens the invitation; the second needs nothing but a name. With sample data nobody
 * can sign in, so the first is shown but not offered.
 */
function AddPersonSheet({ open, canInvite, onClose, onInvite, onAdd }: { open: boolean; canInvite: boolean; onClose: () => void; onInvite: () => void; onAdd: (name: string) => Promise<boolean> }) {
  const [nameOnly, setNameOnly] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) {
      setNameOnly(false)
      setName('')
    }
  }, [open])

  const submit = async () => {
    if (!name.trim() || busy) return
    setBusy(true)
    try {
      // False when the backend refused it; the reason is already on screen, and the name stays.
      if (!(await onAdd(name))) return
      setName('')
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={nameOnly ? 'Expenses only' : 'Add a person'}
      footer={
        nameOnly ? (
          <Button full size="lg" disabled={busy || !name.trim()} onClick={() => void submit()}>
            {busy ? 'Adding…' : 'Add'}
          </Button>
        ) : undefined
      }
    >
      {nameOnly ? (
        <Field label="Name" hint={canInvite ? 'They appear in expenses and groups like anyone else, but have no sign-in and need no e-mail. You can invite them later.' : 'They appear in expenses and groups like anyone else, but have no sign-in and need no e-mail.'}>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void submit()} className={inputClass} placeholder="e.g. Sam" maxLength={40} />
        </Field>
      ) : (
        <div className="space-y-3">
          <Choice
            icon={<MailCheck size={22} />}
            title="Can sign in"
            text={canInvite ? 'They get their own sign-in with their e-mail, and see everything you see.' : 'Not available with sample data: no account can be made here.'}
            onClick={onInvite}
            disabled={!canInvite}
          />
          <Choice icon={<Wallet size={22} />} title="Expenses only" text="Just a name — no e-mail, no sign-in. For anyone you share expenses with: a roommate, a child, a guest." onClick={() => setNameOnly(true)} />
        </div>
      )}
    </Sheet>
  )
}

function Choice({ icon, title, text, onClick, disabled = false }: { icon: ReactNode; title: string; text: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="flex w-full items-start gap-4 rounded-2xl bg-gray-50 p-4 text-left transition-colors enabled:cursor-pointer enabled:hover:bg-gray-100 disabled:opacity-60">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface text-brand-ink shadow-sm">{icon}</span>
      <span className="min-w-0">
        <span className="block font-semibold">{title}</span>
        <span className="mt-0.5 block text-sm leading-6 text-ink-soft">{text}</span>
      </span>
    </button>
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
