import { describe, expect, it } from 'vitest'
import type { Profile } from '../src/lib/types'
import { applyBatch } from '../src/lib/store/applyBatch'
import { EMPTY_SNAPSHOT, type Snapshot, type WriteBatch } from '../src/lib/store/types'
import { emailProblem, peopleRows, personStatus } from '../src/lib/people'

const ME = 'me'
const PARTNER = 'partner'
const BUDDY = 'buddy'

const person = (id: string, patch: Partial<Profile>): Profile => ({
  id,
  user_id: null,
  name: id,
  email: null,
  avatar_color: '#3b82f6',
  avatar_emoji: null,
  default_currency: 'CAD',
  created_by: null,
  archived_at: null,
  created_at: '2026-01-01T00:00:00.000Z',
  ...patch,
})

const partnerInvite = { email: 'partner@example.com', name: 'Partner', avatar_color: '#ec4899', avatar_emoji: null, default_currency: 'CAD' }

function fixture(): Snapshot {
  return {
    ...EMPTY_SNAPSHOT,
    profiles: [person(ME, { user_id: 'u-me', name: 'Me', email: 'me@example.com' }), person(PARTNER, { user_id: 'u-partner', name: 'Partner', email: 'partner@example.com' }), person(BUDDY, { name: 'Buddy' })],
    allowedEmails: [{ email: 'me@example.com', name: 'Me', avatar_color: '#3b82f6', avatar_emoji: null, default_currency: 'CAD' }, partnerInvite],
    friendships: [{ profile_id: ME, friend_id: BUDDY, created_at: '2026-01-01T00:00:00.000Z' }],
    groups: [{ id: 'home', name: 'Home', description: null, kind: 'home', emoji: null, color: null, created_by: null, archived_at: null, created_at: '2026-01-01T00:00:00.000Z' }],
    members: [{ group_id: 'home', profile_id: ME, joined_at: '2026-01-01T00:00:00.000Z', added_by: null }, { group_id: 'home', profile_id: PARTNER, joined_at: '2026-01-01T00:00:00.000Z', added_by: null }],
    expenses: [
      {
        id: 'dinner',
        group_id: 'home',
        description: 'Dinner',
        notes: null,
        amount: 60,
        currency: 'CAD',
        category: 'Dining out',
        expense_date: '2026-01-05',
        payer_profile_id: PARTNER,
        is_payment: false,
        split_method: 'equal',
        source: 'manual',
        import_batch_id: null,
        payment_method_id: null,
        receipt_path: null,
        created_by: PARTNER,
        created_at: '2026-01-05T12:00:00.000Z',
        updated_at: '2026-01-05T12:00:00.000Z',
        deleted_at: null,
      },
    ],
    shares: [
      { expense_id: 'dinner', profile_id: ME, paid: 0, owed: 30 },
      { expense_id: 'dinner', profile_id: PARTNER, paid: 60, owed: 30 },
    ],
  }
}

const byId = (data: Snapshot, id: string) => data.profiles.find((p) => p.id === id)!
const apply = (data: Snapshot, batch: WriteBatch) => applyBatch(data, batch)

describe('e-mail addresses', () => {
  it('are checked as typed and compared tidily', () => {
    expect(emailProblem('')).toBe('Enter their e-mail address.')
    expect(emailProblem('   ')).toBe('Enter their e-mail address.')
    expect(emailProblem('not-an-address')).toMatch(/look like an e-mail/)
    expect(emailProblem('sam@example')).toMatch(/look like an e-mail/)
    expect(emailProblem(' Sam@Example.com ')).toBeNull()
  })
})

describe('person status', () => {
  const data = fixture()

  it('tells apart you, members, invited friends and plain friends', () => {
    expect(personStatus(byId(data, ME), ME, data.allowedEmails)).toBe('you')
    expect(personStatus(byId(data, PARTNER), ME, data.allowedEmails)).toBe('member')
    expect(personStatus(byId(data, BUDDY), ME, data.allowedEmails)).toBe('friend')
    // The address counts in any capitalisation and with spaces around it, on either side.
    expect(personStatus(person(BUDDY, { email: 'buddy@example.com' }), ME, [{ ...partnerInvite, email: 'BUDDY@Example.com' }])).toBe('invited')
    expect(personStatus(person(BUDDY, { email: ' Buddy@Example.com ' }), ME, [{ ...partnerInvite, email: 'buddy@example.com' }])).toBe('invited')
    // An invitation for someone else does not rub off.
    expect(personStatus(person(BUDDY, { email: 'buddy@example.com' }), ME, [partnerInvite])).toBe('friend')
  })

  it('is "removed" for an archived profile, whatever else is true', () => {
    expect(personStatus(byId(data, PARTNER), ME, data.allowedEmails) === 'member').toBe(true)
    expect(personStatus(person(PARTNER, { user_id: 'u', archived_at: '2026-02-01T00:00:00.000Z' }), ME, data.allowedEmails)).toBe('removed')
  })

  it('lists the household in a fixed order, then invitations nobody has used', () => {
    const rows = peopleRows(
      { ...data, allowedEmails: [...data.allowedEmails, { email: 'new@example.com', name: 'New', avatar_color: '#10b981', avatar_emoji: null, default_currency: 'CAD' }] },
      ME,
    )
    expect(rows.map((r) => [r.name, r.status])).toEqual([
      ['Me', 'you'],
      ['Partner', 'member'],
      ['New', 'invited'],
      ['Buddy', 'friend'],
    ])
    // The pending invitation has nobody behind it yet.
    expect(rows[2]!.profile).toBeNull()
    expect(rows[2]!.email).toBe('new@example.com')
    // Removed people are not in the main list.
    expect(peopleRows(apply(data, { people_remove: [BUDDY] }), ME).map((r) => r.name)).toEqual(['Me', 'Partner'])
  })
})

describe('inviting and removing people', () => {
  it('invites a new person: a profile, the sign-up entry and a friendship', () => {
    const out = apply(fixture(), {
      profiles: [person('new', { name: 'New', email: ' New@Example.com ', created_by: ME })],
      allowed_emails: [{ email: ' New@Example.com ', name: 'New', avatar_color: '#10b981', avatar_emoji: null, default_currency: 'CAD' }],
      friendships: [{ profile_id: ME, friend_id: 'new', created_at: '2026-02-01T00:00:00.000Z' }],
    })
    expect(out.allowedEmails.map((a) => a.email)).toEqual(['me@example.com', 'new@example.com', 'partner@example.com'])
    expect(personStatus(byId(out, 'new'), ME, out.allowedEmails)).toBe('invited')
    expect(out.friendships).toHaveLength(2)
  })

  it('inviting an existing friend keeps one profile and replaces a pending entry of the same address', () => {
    const data = { ...fixture(), allowedEmails: [...fixture().allowedEmails, { email: 'buddy@example.com', name: 'Buddy (typo)', avatar_color: '#999999', avatar_emoji: null, default_currency: 'CAD' }] }
    const out = apply(data, {
      profiles: [person(BUDDY, { name: 'Buddy', email: 'buddy@example.com' })],
      allowed_emails: [{ email: 'Buddy@Example.com', name: 'Buddy', avatar_color: '#3b82f6', avatar_emoji: null, default_currency: 'CAD' }],
    })
    expect(out.allowedEmails.filter((a) => a.email === 'buddy@example.com')).toEqual([{ email: 'buddy@example.com', name: 'Buddy', avatar_color: '#3b82f6', avatar_emoji: null, default_currency: 'CAD' }])
    expect(out.profiles).toHaveLength(3)
    expect(peopleRows(out, ME).find((r) => r.name === 'Buddy')?.status).toBe('invited')
  })

  it('cancels an invitation whatever the capitalisation, leaving the friend in place', () => {
    const invited = apply(fixture(), {
      profiles: [person(BUDDY, { email: 'buddy@example.com' })],
      allowed_emails: [{ email: 'buddy@example.com', name: 'Buddy', avatar_color: '#3b82f6', avatar_emoji: null, default_currency: 'CAD' }],
    })
    const out = apply(invited, { allowed_emails_delete: ['Buddy@Example.COM'] })
    expect(out.allowedEmails.map((a) => a.email)).toEqual(['me@example.com', 'partner@example.com'])
    expect(byId(out, BUDDY).archived_at).toBeNull()
    expect(personStatus(byId(out, BUDDY), ME, out.allowedEmails)).toBe('friend')
  })

  it('removes a member: off the list and out of every group, expenses and friendships untouched', () => {
    const out = apply(fixture(), { people_remove: [PARTNER] })
    expect(byId(out, PARTNER).archived_at).not.toBeNull()
    expect(out.allowedEmails.map((a) => a.email)).toEqual(['me@example.com'])
    expect(out.members.map((m) => m.profile_id)).toEqual([ME])
    // What they paid and owe is kept.
    expect(out.expenses).toEqual(fixture().expenses)
    expect(out.shares).toEqual(fixture().shares)
    expect(apply(fixture(), { people_remove: [PARTNER] }).friendships).toEqual(fixture().friendships)
    // Removing twice changes nothing further.
    const twice = apply(out, { people_remove: [PARTNER] })
    expect(byId(twice, PARTNER).archived_at).toBe(byId(out, PARTNER).archived_at)
  })

  it('brings a friend back on their own, but someone with a login only with a new invitation', () => {
    const gone = apply(fixture(), { people_remove: [PARTNER, BUDDY] })
    expect(byId(apply(gone, { people_restore: [PARTNER] }), PARTNER).archived_at).not.toBeNull()
    const back = apply(gone, { allowed_emails: [partnerInvite], people_restore: [PARTNER, BUDDY] })
    expect(byId(back, PARTNER).archived_at).toBeNull()
    expect(byId(back, BUDDY).archived_at).toBeNull()
    // They are not put back in their group.
    expect(back.members.map((m) => m.profile_id)).toEqual([ME])
    expect(personStatus(byId(back, PARTNER), ME, back.allowedEmails)).toBe('member')
  })
})
