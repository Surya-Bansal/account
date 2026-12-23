import { DemoStorage } from './demoStorage'
import { SupabaseStorage } from './supabaseStorage'
import { isGuest } from './guest'
import type { Storage } from './types'

/**
 * Supabase when a project is configured (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY),
 * otherwise demo mode with sample data in this browser. A guest gets the sample data as well:
 * no connection to the database is made for them.
 */
export function createStorage(): { storage: Storage; demo: DemoStorage | null; guest: boolean } {
  const guest = isGuest()
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  if (url && key && !guest) return { storage: new SupabaseStorage(url, key), demo: null, guest }
  const demo = DemoStorage.create(guest ? 'guest' : 'demo')
  return { storage: demo, demo, guest }
}

export const DEFAULT_CURRENCY = (import.meta.env.VITE_DEFAULT_CURRENCY as string | undefined) || 'CAD'
