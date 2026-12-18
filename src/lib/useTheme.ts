import { useCallback, useEffect, useState } from 'react'
import { applyTheme, isDark, readTheme, saveTheme, systemPrefersDark, type Theme } from './theme'

/** The appearance choice, live: `dark` is what is on screen now, which follows the device when the choice is "system". */
export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(readTheme)
  const [systemDark, setSystemDark] = useState(systemPrefersDark)

  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => setSystemDark(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  // index.html already painted the saved choice; this keeps the page and the browser bar in step
  // when the choice or the device setting changes.
  useEffect(() => {
    applyTheme(theme)
  }, [theme, systemDark])

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next)
    saveTheme(next)
  }, [])

  return { theme, dark: isDark(theme, systemDark), setTheme }
}
