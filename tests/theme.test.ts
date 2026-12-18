import { describe, expect, it } from 'vitest'
import { isDark, readTheme, saveTheme, toggled, THEME_KEY } from '../src/lib/theme'

function fakeStorage(initial: Record<string, string> = {}): { storage: Storage; data: Map<string, string> } {
  const data = new Map(Object.entries(initial))
  const storage = {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (k: string) => data.get(k) ?? null,
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => void data.delete(k),
    setItem: (k: string, v: string) => void data.set(k, v),
  } as Storage
  return { storage, data }
}

describe('appearance', () => {
  it('follows the device until something else is chosen', () => {
    expect(readTheme(null)).toBe('system')
    expect(readTheme(fakeStorage().storage)).toBe('system')
    expect(readTheme(fakeStorage({ [THEME_KEY]: 'not a mode' }).storage)).toBe('system')
  })

  it('remembers each of the three choices', () => {
    const { storage } = fakeStorage({ [THEME_KEY]: 'dark' })
    expect(readTheme(storage)).toBe('dark')
    expect(readTheme(fakeStorage({ [THEME_KEY]: 'system' }).storage)).toBe('system')
    expect(readTheme(fakeStorage({ [THEME_KEY]: 'light' }).storage)).toBe('light')
  })

  it('saves a choice, and copes when storage is blocked', () => {
    const { storage, data } = fakeStorage()
    saveTheme('dark', storage)
    expect(data.get(THEME_KEY)).toBe('dark')
    const blocked = { getItem: () => 'dark', setItem: () => { throw new Error('QuotaExceededError') } }
    expect(() => saveTheme('light', blocked)).not.toThrow()
    expect(readTheme({ getItem: () => { throw new Error('SecurityError') } })).toBe('system')
  })

  it('is dark when chosen, or when following a device in dark mode', () => {
    expect(isDark('dark', false)).toBe(true)
    expect(isDark('dark', true)).toBe(true)
    expect(isDark('light', true)).toBe(false)
    expect(isDark('light', false)).toBe(false)
    expect(isDark('system', true)).toBe(true)
    expect(isDark('system', false)).toBe(false)
  })

  it('toggles from what is on screen, so a device in dark mode goes back to light', () => {
    expect(toggled(true)).toBe('light')
    expect(toggled(false)).toBe('dark')
  })
})
