import { useRef, useState, type ReactNode } from 'react'
import { Bookmark, CalendarClock, Download, FileUp, HardDrive, Undo2 } from 'lucide-react'
import { useApp } from '../lib/store/AppStore'
import { backupTitle, backupWhen, formatBytes, parseBackupFile, type BackupData } from '../lib/backup'
import { relativeTime } from '../lib/dates'
import { Button, Sheet } from './ui'

/**
 * Saved copies of everything: make one, see when the last was made, put one back, and keep one as
 * a file. Weekly copies are made by the app itself; this is where they are managed.
 */
export function BackupsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { backups, backupDue, mode, guest, createBackup, restoreBackup, downloadBackup, restoreFromFile, toast } = useApp()
  /** What is in progress: making a copy, or the id of the copy being put back or saved. */
  const [busy, setBusy] = useState<'create' | string | null>(null)
  /** The stored copy that is about to be put back. */
  const [confirming, setConfirming] = useState<string | null>(null)
  /** A saved file that was picked and is about to be put back. */
  const [picked, setPicked] = useState<BackupData | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const run = async (what: 'create' | string, work: () => Promise<void>, done: string) => {
    setBusy(what)
    try {
      await work()
      toast(done, 'success')
    } catch (e) {
      toast(e instanceof Error ? e.message : 'That didn’t work', 'error')
    } finally {
      setBusy(null)
    }
  }

  /** "December 19, 2026, 6:54 a.m." — copies made the same day are told apart by the time. */
  const when = backupWhen

  const pickFile = async (file: File | undefined) => {
    if (!file) return
    try {
      setPicked(parseBackupFile(await file.text()))
      setConfirming(null)
    } catch (e) {
      toast(e instanceof Error ? e.message : 'That file could not be read', 'error')
    }
  }

  const newest = backups[0]

  return (
    <Sheet open={open} onClose={onClose} title="Backups">
      <div className="space-y-5">
        <p className="text-sm leading-6 text-ink-soft">
          A copy of everything is made by itself the first time anyone opens the app after a week without one. Restoring a copy puts every expense, person and setting back the way it was.
        </p>

        <div className="rounded-xl bg-gray-50 p-4 text-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="font-semibold">{newest ? `${backupTitle(newest)} · ${relativeTime(newest.created_at)}` : 'No copy yet'}</span>
            {newest && <span className="text-xs text-ink-soft">{newest.expense_count} expenses</span>}
          </div>
          <p className="mt-1 text-xs text-ink-soft">
            {backupDue ? 'A weekly copy is due. It is made the next time the app opens — or make one now.' : 'The next weekly copy is made when a week has passed since the last one.'}
          </p>
        </div>

        <Button full disabled={busy !== null} onClick={() => void run('create', async () => { await createBackup('manual') }, 'Copy made')}>
          <Bookmark size={16} /> Back up now
        </Button>

        <section aria-label="Saved copies">
          <h3 className="mb-2 text-sm font-semibold text-ink-soft">Saved copies</h3>
          {backups.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line p-4 text-sm text-ink-soft">Nothing saved yet.</p>
          ) : (
            <ul className="divide-y divide-line/70 overflow-hidden rounded-xl bg-surface ring-1 ring-line">
              {backups.map((b) => (
                <li key={b.id} className="p-3">
                  {confirming === b.id ? (
                    <ConfirmPanel
                      title={`Put everything back the way it was on ${when(b.created_at)}?`}
                      text="What you have now is saved as its own copy first, so this can be undone."
                      busyLabel="Restoring…"
                      busy={busy !== null}
                      onConfirm={() => void run(b.id, async () => { await restoreBackup(b.id); onClose() }, `Restored the copy from ${when(b.created_at)}`)}
                      onCancel={() => setConfirming(null)}
                    />
                  ) : (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand-ink" aria-hidden="true">
                        {b.kind === 'auto' ? <CalendarClock size={20} /> : b.label === 'Before restoring' ? <Undo2 size={20} /> : <Bookmark size={20} />}
                      </span>
                      {/* Wants this much room for its second line; the buttons drop below when there is not. */}
                      <span className="min-w-0 flex-1 basis-64">
                        <span className="block truncate font-semibold">{backupTitle(b)}</span>
                        <span className="block truncate text-xs text-ink-soft">
                          {when(b.created_at, 'medium')} · {b.expense_count} expenses · {formatBytes(b.size_bytes)}
                        </span>
                      </span>
                      <span className="ml-auto flex shrink-0 gap-1">
                        <Button size="sm" variant="secondary" aria-label={`Save the copy from ${when(b.created_at)} as a file`} title="Save as a file" disabled={busy !== null} onClick={() => void run(b.id, () => downloadBackup(b.id), 'Backup file saved to your downloads')}>
                          <Download size={15} />
                        </Button>
                        <Button size="sm" aria-label={`Restore the copy from ${when(b.created_at)}`} title="Restore" disabled={busy !== null} onClick={() => { setPicked(null); setConfirming(b.id) }}>
                          Restore
                        </Button>
                      </span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label="Restore from a file">
          {picked ? (
            <ConfirmPanel
              title={`Put everything back the way it was on ${when(picked.taken_at)}?`}
              text={`The file holds ${picked.expenses.length} expenses. What you have now is saved as its own copy first, so this can be undone.`}
              busyLabel="Restoring…"
              busy={busy !== null}
              onConfirm={() =>
                void run('file', async () => {
                  await restoreFromFile(JSON.stringify(picked))
                  onClose()
                }, `Restored the copy from ${when(picked.taken_at)}`)
              }
              onCancel={() => setPicked(null)}
            />
          ) : (
            <>
              <Button variant="secondary" full disabled={busy !== null} onClick={() => fileInput.current?.click()}>
                <FileUp size={16} /> Restore from a saved file
              </Button>
              <input ref={fileInput} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { void pickFile(e.target.files?.[0]); e.target.value = '' }} />
            </>
          )}
        </section>

        <ul className="space-y-2 text-xs leading-5 text-ink-soft">
          <Note>The two newest weekly copies are kept, and the three newest made by hand or just before a restore. Older ones go.</Note>
          <Note>Receipt photos are not included in copies. They stay where they are, and a photo deleted since the copy does not come back.</Note>
          <Note>
            {mode === 'demo'
              ? (guest ? 'As a guest, copies live only in this browser.' : 'In demo mode copies live only in this browser.')
              : 'A copy kept inside the database cannot help if the whole Supabase project is ever lost. Save a file now and then, and keep it somewhere other than this device.'}
          </Note>
        </ul>
      </div>
    </Sheet>
  )
}

function ConfirmPanel({ title, text, busyLabel, busy, onConfirm, onCancel }: { title: string; text: string; busyLabel: string; busy: boolean; onConfirm: () => void; onCancel: () => void }) {
  return (
    <div className="space-y-3 rounded-xl bg-rose-50 p-4">
      <p className="font-semibold text-gray-900">{title}</p>
      <p className="text-sm leading-6 text-ink-soft">{text}</p>
      <div className="space-y-2">
        <Button variant="danger-solid" full disabled={busy} onClick={onConfirm}>
          {busy ? busyLabel : 'Yes, restore'}
        </Button>
        <Button variant="secondary" full disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

function Note({ children }: { children: ReactNode }) {
  return (
    <li className="flex gap-2">
      <HardDrive size={14} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </li>
  )
}
