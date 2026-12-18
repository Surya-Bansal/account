import { Navigate, Route, Routes } from 'react-router-dom'
import { lazy, Suspense } from 'react'
import { ChartPie, RotateCw, TriangleAlert } from 'lucide-react'
import { AppProvider, useApp } from './lib/store/AppStore'
import { AppShell } from './components/AppShell'
import { Button } from './components/ui'
import LoginPage from './pages/LoginPage'
import SetupProfilePage from './pages/SetupProfilePage'
import NoAccessPage from './pages/NoAccessPage'
import OverviewPage from './pages/OverviewPage'
import AccountsPage from './pages/AccountsPage'
import PeoplePage from './pages/PeoplePage'
import GroupDetailPage from './pages/GroupDetailPage'
import FriendDetailPage from './pages/FriendDetailPage'
import AddExpensePage from './pages/AddExpensePage'
import ExpenseDetailPage from './pages/ExpenseDetailPage'
import ActivityPage from './pages/ActivityPage'
import SettingsPage from './pages/SettingsPage'
import SearchPage from './pages/SearchPage'
import ImportPage from './pages/ImportPage'
import RulesPage from './pages/RulesPage'

// The import wizards are only loaded when someone starts an import.
const CsvImportPage = lazy(() => import('./pages/CsvImportPage'))
const StatementImportPage = lazy(() => import('./pages/StatementImportPage'))

function Splash() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-paper">
      <div className="flex flex-col items-center gap-3 text-ink-soft">
        <span className="flex h-14 w-14 animate-pulse items-center justify-center rounded-3xl bg-brand text-white shadow-lg">
          <ChartPie size={26} />
        </span>
        <span className="text-sm font-medium">Loading your accounts…</span>
      </div>
    </div>
  )
}

/** Decides what to show: sign-in, first-time profile setup, no access, an error, or the app itself. */
function Gate() {
  const { status, user, access, me, mode, error, data, refresh } = useApp()
  if (status === 'loading' && data.profiles.length === 0) return <Splash />
  if (mode === 'supabase' && !user) return <LoginPage />
  if (status === 'error' && data.profiles.length === 0) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper px-6">
        <div className="max-w-md rounded-3xl bg-surface p-8 text-center shadow-md">
          <TriangleAlert size={36} className="mx-auto mb-3 text-amber-500" />
          <h1 className="text-lg font-bold">Couldn’t load your data</h1>
          <p className="mt-2 text-sm text-ink-soft">{error}</p>
          <Button className="mt-5" onClick={() => void refresh()}>
            <RotateCw size={16} /> Try again
          </Button>
        </div>
      </div>
    )
  }
  if (mode === 'supabase' && user && !me) {
    if (access === 'removed' || access === 'none') return <NoAccessPage status={access} />
    // Invited (or an older database script that can't say): the profile form, which sorts out the rest.
    if (access !== null) return <SetupProfilePage />
    return <Splash />
  }
  return <AppShell />
}

export default function App() {
  return (
    <AppProvider>
      <Suspense fallback={<Splash />}>
        <Routes>
          <Route element={<Gate />}>
            <Route index element={<OverviewPage />} />
            <Route path="accounts" element={<AccountsPage />} />
            {/* The groups and friends lists used to be separate pages; old links still land in the right place. */}
            <Route path="groups" element={<Navigate to="/accounts" replace />} />
            <Route path="friends" element={<Navigate to="/accounts" replace />} />
            <Route path="account" element={<Navigate to="/settings" replace />} />
            <Route path="groups/:id" element={<GroupDetailPage />} />
            <Route path="friends/:id" element={<FriendDetailPage />} />
            <Route path="people" element={<PeoplePage />} />
            <Route path="add" element={<AddExpensePage />} />
            <Route path="expenses/:id" element={<ExpenseDetailPage />} />
            <Route path="activity" element={<ActivityPage />} />
            <Route path="search" element={<SearchPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="import" element={<ImportPage />} />
            <Route path="import/csv" element={<CsvImportPage />} />
            <Route path="import/statement" element={<StatementImportPage />} />
            <Route path="rules" element={<RulesPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </Suspense>
    </AppProvider>
  )
}
