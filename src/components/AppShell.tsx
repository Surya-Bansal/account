import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Activity, ArrowUpRight, ChartPie, Plus, Settings, Wallet } from 'lucide-react'
import { useApp } from '../lib/store/AppStore'
import { cn } from '../lib/cn'
import { Avatar } from './Avatar'
import { LinkToAdd } from './LinkToAdd'
import { ThemeToggleButton } from './Appearance'
import { Toasts } from './Toasts'

const TABS = [
  { to: '/', label: 'Overview', icon: ChartPie, end: true },
  { to: '/accounts', label: 'Accounts', icon: Wallet },
  { to: '/activity', label: 'Activity', icon: Activity },
  { to: '/settings', label: 'Settings', icon: Settings },
]

export function AppShell() {
  const { me, mode, guest } = useApp()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const addTo = addTarget(pathname)
  // A group's or a friend's own page still counts as the Accounts tab; the Overview is only the front page.
  const isActive = (tab: (typeof TABS)[number]) =>
    tab.end ? pathname === tab.to : pathname.startsWith(tab.to) || (tab.to === '/accounts' && (pathname.startsWith('/groups') || pathname.startsWith('/friends')))
  // Charts want more room than lists do.
  const wide = pathname === '/'
  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-surface lg:flex">
        <NavLink to="/" className="flex items-center gap-3 px-6 pb-2 pt-6">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand text-white shadow-sm">
            <ChartPie size={20} />
          </span>
          <span className="text-lg font-bold tracking-tight">Accounts</span>
        </NavLink>
        <nav className="mt-6 flex flex-col gap-1 px-3">
          {TABS.map((t) => (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.end}
              className={() => cn('flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium transition-colors', isActive(t) ? 'bg-brand/10 text-brand-ink' : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900')}
            >
              <t.icon size={20} />
              {t.label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto px-4 pb-5">
          <button
            type="button"
            onClick={() => navigate(addTo)}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-2.5 text-[15px] font-semibold text-white shadow-sm transition-colors hover:bg-brand-dark"
          >
            <Plus size={18} /> Add expense
          </button>
          {me && (
            <NavLink to="/settings" className="mt-3 flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-gray-100">
              <Avatar profile={me} size="sm" />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{me.name}</span>
              <ArrowUpRight size={16} className="text-gray-400" />
            </NavLink>
          )}
          <ThemeToggleButton className="mt-1" />
          {mode === 'demo' && <p className="mt-2 px-2 text-xs text-ink-soft">{guest ? 'Guest — sample data. Changes stay in this browser.' : 'Demo mode — changes stay in this browser.'}</p>}
        </div>
      </aside>

      <div className="lg:pl-64">
        <main className={cn('mx-auto w-full px-4 pb-28 pt-4 sm:px-6 lg:pb-12 lg:pt-8', wide ? 'max-w-6xl' : 'max-w-3xl')}>
          <Outlet />
        </main>
      </div>

      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 backdrop-blur lg:hidden" aria-label="Main">
        <div className="grid h-16 grid-cols-5 items-center">
          <TabLink tab={TABS[0]!} active={isActive(TABS[0]!)} />
          <TabLink tab={TABS[1]!} active={isActive(TABS[1]!)} />
          <div className="flex justify-center">
            <LinkToAdd to={addTo} />
          </div>
          <TabLink tab={TABS[2]!} active={isActive(TABS[2]!)} />
          <TabLink tab={TABS[3]!} active={isActive(TABS[3]!)} />
        </div>
      </nav>
      <Toasts />
    </div>
  )
}

/** The add-expense form opens on whatever you were looking at: a group, a friend, or the last one used. */
function addTarget(pathname: string): string {
  const group = /^\/groups\/([^/]+)/.exec(pathname)
  if (group) return `/add?group=${group[1]!}`
  const friend = /^\/friends\/([^/]+)/.exec(pathname)
  if (friend) return `/add?friend=${friend[1]!}`
  return '/add'
}

function TabLink({ tab, active }: { tab: (typeof TABS)[number]; active: boolean }) {
  return (
    <NavLink to={tab.to} end={tab.end} className={cn('flex flex-col items-center gap-1 py-2 text-[11px] font-medium transition-colors', active ? 'text-brand-ink' : 'text-gray-500')}>
      <tab.icon size={22} strokeWidth={active ? 2.4 : 2} />
      {tab.label}
    </NavLink>
  )
}
