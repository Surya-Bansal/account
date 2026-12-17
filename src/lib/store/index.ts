import { DemoStorage } from './demoStorage'
import { SupabaseStorage } from './supabaseStorage'
import type { Storage } from './types'

/**
 * Supabase when a project is configured (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY),
 * otherwise demo mode with sample data in this browser.
 */
export function createStorage(): { storage: Storage; demo: DemoStorage | null } {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  if (url && key) return { storage: new SupabaseStorage(url, key), demo: null }
  const demo = DemoStorage.create()
  return { storage: demo, demo }
}

export const DEFAULT_CURRENCY = (import.meta.env.VITE_DEFAULT_CURRENCY as string | undefined) || 'CAD'
