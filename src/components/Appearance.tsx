import { Monitor, Moon, Sun } from 'lucide-react'
import { toggled, type Theme } from '../lib/theme'
import { useTheme } from '../lib/useTheme'
import { cn } from '../lib/cn'

const CHOICES: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
]

/** Light, Dark or System, as three segments. "System" follows the device's own dark mode setting. */
export function AppearanceSwitch({ compact = false, className }: { compact?: boolean; className?: string }) {
  const { theme, setTheme } = useTheme()
  return (
    <div role="radiogroup" aria-label="Appearance" className={cn('flex gap-1 rounded-xl bg-gray-100 p-1', className)}>
      {CHOICES.map(({ value, label, icon: Icon }) => {
        const on = theme === value
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={label}
            title={label}
            onClick={() => setTheme(value)}
            className={cn(
              'flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors',
              on ? 'bg-raised text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800',
            )}
          >
            <Icon size={16} />
            {!compact && label}
          </button>
        )
      })}
    </div>
  )
}

/** One button that flips between light and dark. */
export function ThemeToggleButton({ className }: { className?: string }) {
  const { dark, setTheme } = useTheme()
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode'
  return (
    <button
      type="button"
      onClick={() => setTheme(toggled(dark))}
      aria-label={label}
      title={label}
      aria-pressed={dark}
      className={cn('flex w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900', className)}
    >
      {dark ? <Sun size={18} /> : <Moon size={18} />}
      <span className="min-w-0 flex-1 truncate text-left">{dark ? 'Light mode' : 'Dark mode'}</span>
    </button>
  )
}
