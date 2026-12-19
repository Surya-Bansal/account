import { Link, useNavigate } from 'react-router-dom'
import { Banknote, ChevronRight, Upload } from 'lucide-react'
import { useApp } from '../lib/store/AppStore'
import { formatDate, relativeTime } from '../lib/dates'
import { EmptyState, PageHeader } from '../components/ui'

/** Import hub: bring in a CSV export or a bank statement, and see past imports. */
export default function ImportPage() {
  const { data, me } = useApp()
  const navigate = useNavigate()
  const batches = data.batches.filter((b) => !b.group_id || data.groups.some((g) => g.id === b.group_id)).slice(0, 20)

  return (
    <>
      <PageHeader title="Import" onBack={() => navigate('/settings')} />

      <div className="grid gap-3 sm:grid-cols-2">
        <Link to="/import/csv" className="group rounded-2xl bg-surface p-5 shadow-[0_1px_2px_rgba(16,24,40,0.06)] transition-shadow hover:shadow-md">
          <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <Upload size={22} />
          </span>
          <h2 className="font-semibold">From a CSV export</h2>
          <p className="mt-1 text-sm text-ink-soft">Upload a CSV export of your expenses from another app. Every expense keeps its date, category and amount. Bring it in as your household’s own spending, with nobody owing anybody, or keep who paid and who owes what.</p>
        </Link>
        <Link to="/import/statement" className="group rounded-2xl bg-surface p-5 shadow-[0_1px_2px_rgba(16,24,40,0.06)] transition-shadow hover:shadow-md">
          <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-50 text-sky-600">
            <Banknote size={22} />
          </span>
          <h2 className="font-semibold">Bank statement</h2>
          <p className="mt-1 text-sm text-ink-soft">Upload a Scotiabank, BMO, CIBC, PC Financial or other statement (PDF, CSV, Excel, OFX). Similar names are picked out and filed for you to confirm.</p>
        </Link>
      </div>

      <h2 className="mb-2 mt-7 font-semibold">Past imports</h2>
      {batches.length === 0 ? (
        <EmptyState icon={<Upload size={26} />} title="Nothing imported yet" text="Files you bring in are listed here with a count of what was added." />
      ) : (
        <ul className="divide-y divide-line/70 overflow-hidden rounded-2xl bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
          {batches.map((b) => {
            const group = b.group_id ? data.groups.find((g) => g.id === b.group_id) : undefined
            return (
              <li key={b.id} className="flex items-center gap-3 px-4 py-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-600">{b.kind === 'csv' ? <Upload size={18} /> : <Banknote size={18} />}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{b.file_name}</div>
                  <div className="truncate text-xs text-ink-soft">
                    {b.imported_rows} of {b.total_rows} rows added
                    {group ? ` · ${group.name}` : ''}
                    {me && b.created_by && b.created_by !== me.id ? ` · by ${data.profiles.find((p) => p.id === b.created_by)?.name ?? 'someone'}` : ''}
                  </div>
                </div>
                <span className="shrink-0 text-xs text-ink-soft" title={formatDate(b.created_at.slice(0, 10), 'long')}>
                  {relativeTime(b.created_at)}
                </span>
                <ChevronRight size={16} className="shrink-0 text-gray-300" />
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
