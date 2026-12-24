import type { AllowedEmail, Profile } from './types'
import type { Snapshot } from './store/types'

/** How a person relates to the household — decides what the People page offers for them. */
export type PersonStatus = 'you' | 'member' | 'invited' | 'friend' | 'removed'

export const STATUS_LABEL: Record<PersonStatus, string> = {
  you: 'This is you',
  member: 'Can sign in',
  invited: 'Invited · waiting for them to sign up',
  friend: 'Expenses only · no e-mail, no sign-in',
  removed: 'Removed',
}

/** Why nobody can be invited to sign in while the app runs on sample data: no account can be made there. */
export const INVITES_UNAVAILABLE = 'Inviting someone to sign in is not available with sample data.'

/** E-mail addresses are compared and stored trimmed and in lower case, as the database does. */
export function emailKey(email: string | null | undefined): string {
  return (email ?? '').trim().toLowerCase()
}

/** Whether two e-mail addresses name the same inbox. */
export function sameEmail(a: string | null | undefined, b: string | null | undefined): boolean {
  const key = emailKey(b)
  return key !== '' && emailKey(a) === key
}

/** What is wrong with an e-mail address as it was typed, or null when it can be used. */
export function emailProblem(email: string): string | null {
  const e = emailKey(email)
  if (!e) return 'Enter their e-mail address.'
  if (e.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return 'That doesn’t look like an e-mail address.'
  return null
}

export function personStatus(profile: Profile, meId: string | null, allowed: AllowedEmail[]): PersonStatus {
  if (profile.archived_at) return 'removed'
  if (profile.id === meId) return 'you'
  if (profile.user_id) return 'member'
  return allowed.some((a) => sameEmail(a.email, profile.email)) ? 'invited' : 'friend'
}

export interface PersonRow {
  key: string
  name: string
  email: string | null
  avatar_color: string
  avatar_emoji: string | null
  status: PersonStatus
  /** null for an invitation whose holder has not created an account yet. */
  profile: Profile | null
}

const STATUS_ORDER: Record<PersonStatus, number> = { you: 0, member: 1, invited: 2, friend: 3, removed: 4 }

/** Everyone the People page lists in its main section: the household, then invitations nobody has used yet. */
export function peopleRows(data: Snapshot, meId: string | null): PersonRow[] {
  const rows: PersonRow[] = data.profiles
    .filter((p) => !p.archived_at)
    .map((p) => ({ key: p.id, name: p.name, email: p.email, avatar_color: p.avatar_color, avatar_emoji: p.avatar_emoji, status: personStatus(p, meId, data.allowedEmails), profile: p }))
  for (const a of data.allowedEmails) {
    if (rows.some((r) => r.profile && sameEmail(r.profile.email, a.email))) continue
    rows.push({ key: `email:${a.email}`, name: a.name, email: a.email, avatar_color: a.avatar_color, avatar_emoji: a.avatar_emoji, status: 'invited', profile: null })
  }
  return rows.sort((x, y) => STATUS_ORDER[x.status] - STATUS_ORDER[y.status] || x.name.localeCompare(y.name))
}
