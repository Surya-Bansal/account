import { describe, expect, it } from 'vitest'
import { BACKUP_EVERY_MS, backupFileName, backupWhen, fromBackupData, formatBytes, isBackupDue, parseBackupFile, sameContents, toBackupData } from '../src/lib/backup'
import type { BackupInfo } from '../src/lib/types'
import { EMPTY_SNAPSHOT, type Snapshot } from '../src/lib/store/types'

const now = Date.parse('2026-12-18T12:00:00.000Z')

/** A list entry for a copy made so many days ago (seven makes exactly a week). */
const copy = (id: string, daysAgo: number, patch: Partial<BackupInfo> = {}): BackupInfo => ({
  id,
  kind: 'auto',
  label: null,
  created_at: new Date(now - (daysAgo * BACKUP_EVERY_MS) / 7).toISOString(),
  created_by: null,
  size_bytes: 1000,
  expense_count: 3,
  ...patch,
})

const snapshot: Snapshot = {
  ...EMPTY_SNAPSHOT,
  profiles: [{ id: 'p1', user_id: null, name: 'Sam', email: null, avatar_color: '#3b82f6', avatar_emoji: null, default_currency: 'CAD', created_by: null, archived_at: null, created_at: '2026-01-01T00:00:00.000Z' }],
  allowedEmails: [{ email: 'me@example.com', name: 'Me', avatar_color: '#ec4899', avatar_emoji: null, default_currency: 'CAD' }],
  budgets: [{ category: 'Groceries', monthly_amount: 600, updated_by: 'p1', updated_at: '2026-01-01T00:00:00.000Z' }],
  categories: [{ name: 'Coffee', color: '#ea580c', icon: 'Utensils', archived_at: null, created_by: 'p1', created_at: '2026-01-01T00:00:00.000Z' }],
  backups: [copy('b1', 3)],
}

describe('when a weekly copy is due', () => {
  it('is due when there is none, and once a week has passed since the newest', () => {
    expect(isBackupDue([], now)).toBe(true)
    expect(isBackupDue([copy('a', 3)], now)).toBe(false)
    expect(isBackupDue([copy('a', 3), copy('b', 6, { kind: 'manual' })], now)).toBe(false)
    expect(isBackupDue([copy('a', 10)], now)).toBe(true)
    // The newest counts, whichever kind it is.
    expect(isBackupDue([copy('a', 10), copy('b', 2, { kind: 'manual' })], now)).toBe(false)
  })

  it('ignores a date that cannot be read', () => {
    expect(isBackupDue([copy('a', 3, { created_at: 'not a date' })], now)).toBe(true)
  })
})

describe('a saved copy', () => {
  it('round-trips: what goes in is what comes out', () => {
    const data = toBackupData(snapshot, '2026-12-18T12:00:00.000Z')
    expect(data.format).toBe(1)
    expect(data.taken_at).toBe('2026-12-18T12:00:00.000Z')
    expect(data.allowed_emails).toEqual(snapshot.allowedEmails)
    expect(data.payment_methods).toEqual([])
    // The list of copies is not part of a copy.
    expect('backups' in data).toBe(false)
    const back = fromBackupData(parseBackupFile(JSON.stringify(data)))
    expect(back).toEqual({ ...snapshot, backups: undefined })
  })

  it('is read from a file, and anything else is refused with a plain message', () => {
    const good = JSON.stringify(toBackupData(snapshot))
    expect(parseBackupFile(good).profiles).toHaveLength(1)
    const base = toBackupData(snapshot)
    const bad = [
      '',
      'null',
      '42',
      '"text"',
      '{}',
      '{"format":2}',
      JSON.stringify({ ...base, format: '1' }),
      JSON.stringify({ ...base, expenses: {} }),
      JSON.stringify({ ...base, shares: [null] }),
      JSON.stringify({ ...base, groups: [[]] }),
      JSON.stringify({ ...base, budgets: undefined }),
      JSON.stringify({ ...base, categories: 'x' }),
      '{ "format": 1,',
    ]
    for (const text of bad) expect(() => parseBackupFile(text), text.slice(0, 40)).toThrow('That file is not an Accounts backup.')
    // A copy from before categories could be changed simply has no list of them.
    expect(parseBackupFile(JSON.stringify({ ...base, categories: undefined })).categories).toEqual([])
  })

  it('is the same as another when the rows match, whatever the activity log says', () => {
    const earlier = toBackupData(snapshot, '2026-12-11T12:00:00.000Z')
    expect(sameContents(earlier, toBackupData(snapshot, '2026-12-18T12:00:00.000Z'))).toBe(true)
    // Saving a copy writes to the activity log; that alone must not make the next weekly copy due.
    const logged: Snapshot = {
      ...snapshot,
      activity: [{ id: 'x', kind: 'backup_created', actor_profile_id: 'p1', group_id: null, expense_id: null, target_profile_id: null, detail: null, created_at: '2026-12-18T12:00:00.000Z' }],
    }
    expect(sameContents(earlier, toBackupData(logged))).toBe(true)
    const changed: Snapshot = { ...snapshot, budgets: [{ category: 'Groceries', monthly_amount: 500, updated_by: null, updated_at: '2026-01-02T00:00:00.000Z' }] }
    expect(sameContents(earlier, toBackupData(changed))).toBe(false)
    // So does removing a category.
    const removed: Snapshot = { ...snapshot, categories: [{ ...snapshot.categories[0]!, archived_at: '2026-01-02T00:00:00.000Z' }] }
    expect(sameContents(earlier, toBackupData(removed))).toBe(false)
  })

  it('is named after the day it was taken, in the local time zone', () => {
    const local = new Date(2026, 11, 18, 12, 0, 0)
    expect(backupFileName(local.toISOString())).toBe('accounts-backup-2026-12-18.json')
    expect(formatBytes(900)).toBe('900 B')
    expect(formatBytes(75_000)).toBe('73 KB')
    expect(formatBytes(2_400_000)).toBe('2.3 MB')
  })

  it('says when it was taken down to the minute, so two from one day are told apart', () => {
    const morning = backupWhen(new Date(2026, 11, 19, 6, 54).toISOString())
    const evening = backupWhen(new Date(2026, 11, 19, 18, 5).toISOString())
    expect(morning).toMatch(/^December 19, 2026, /)
    expect(morning).not.toBe(evening)
    expect(morning).toMatch(/6:54/)
    expect(evening).toMatch(/6:05/)
    // Shorter for the list, where space is tight.
    expect(backupWhen(new Date(2025, 0, 5, 9, 7).toISOString(), 'medium')).toMatch(/^Jan 5, 2025, .*9:07/)
    expect(backupWhen(undefined)).toBe('an unknown date')
    expect(backupWhen('not a date')).toBe('an unknown date')
  })
})
