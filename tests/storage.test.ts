import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category } from '../src/lib/types'
import type { WriteBatch } from '../src/lib/store/types'

/** Stands in for the Supabase client, so that only what the storage layer adds is under test. */
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ rpc }),
}))

import { SupabaseStorage } from '../src/lib/store/supabaseStorage'

const row: Category = { name: 'Coffee', color: '#ea580c', icon: 'Utensils', archived_at: null, created_by: null, created_at: '2026-12-18T12:00:00.000Z' }
const storage = () => new SupabaseStorage('https://example.supabase.co', 'public-anon-key')

beforeEach(() => rpc.mockReset())

describe('saving to the live database', () => {
  it('sends every change in one call, and hands back what was written', async () => {
    rpc.mockResolvedValueOnce({ data: { categories: 1 }, error: null })
    const batch: WriteBatch = { categories: [row] }
    expect(await storage().write(batch)).toEqual({ categories: 1 })
    expect(rpc).toHaveBeenCalledWith('acct_bulk_write', { p_payload: batch })
  })

  it('is refused, with a plain message, when the database quietly ignored a kind of change', async () => {
    // A script from before categories could be changed knows nothing of that key: it saves nothing, and says nothing.
    rpc.mockResolvedValueOnce({ data: { budgets: 0 }, error: null })
    await expect(storage().write({ categories: [row] })).rejects.toThrow('The database needs updating for this.')
  })

  it('passes on the database’s own reasons in plain words', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'Only household members can make changes.' } })
    await expect(storage().write({ categories: [row] })).rejects.toThrow('This account is not part of the household, so it can’t make changes.')
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'new row for relation "acct_categories" violates check constraint "acct_categories_color_check"' } })
    await expect(storage().write({ categories: [row] })).rejects.toThrow('Could not save: new row for relation')
  })
})
