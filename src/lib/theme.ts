/**
 * Light, dark, or follow the device. The choice is remembered in this browser; the page itself is
 * styled by a `dark` class on <html>, which index.html sets before anything is painted.
 */
export type Theme = 'light' | 'dark' | 'system'

export const THEMES: Theme[] = ['light', 'dark', 'system']

export const THEME_KEY = 'accounts.theme'

/** The colour of the browser's own bar in each mode. */
export const BAR_COLOR = { light: '#4f46e5', dark: '#10131a' } as const

function isTheme(value: string | null): value is Theme {
  return value === 'light' || value === 'dark' || value === 'system'
}

/** The saved choice: follows the device until something else is chosen. */
export function readTheme(storage: Pick<Storage, 'getItem'> | null = safeStorage()): Theme {
  try {
    const saved = storage?.getItem(THEME_KEY) ?? null
    return isTheme(saved) ? saved : 'system'
  } catch {
    return 'system'
  }
}

export function saveTheme(theme: Theme, storage: Pick<Storage, 'setItem'> | null = safeStorage()): void {
  try {
    storage?.setItem(THEME_KEY, theme)
  } catch {
    // Storage is blocked (private browsing): the choice lasts as long as the page is open.
  }
}

/** Whether the device is set to dark mode right now. */
export function systemPrefersDark(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches
}

/** Whether a choice means dark at the moment. */
export function isDark(theme: Theme, systemDark: boolean): boolean {
  return theme === 'dark' || (theme === 'system' && systemDark)
}

/** Where the quick toggle goes: back to light from dark, otherwise to dark. */
export function toggled(dark: boolean): Theme {
  return dark ? 'light' : 'dark'
}

/** Puts a choice on the page: the class every dark style hangs on, and the browser bar's colour. */
export function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return
  const dark = isDark(theme, systemPrefersDark())
  document.documentElement.classList.toggle('dark', dark)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? BAR_COLOR.dark : BAR_COLOR.light)
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}
