import { useRef, useState, type ReactNode } from 'react'
import { FileText, Upload } from 'lucide-react'
import { cn } from '../lib/cn'

/** Drop zone that also works as a plain "choose a file" button. */
export function FilePick({ accept, hint, onFile, busy, children }: { accept: string; hint: string; onFile: (file: File) => void; busy?: boolean; children?: ReactNode }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="Choose a file"
      onClick={() => input.current?.click()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') input.current?.click()
      }}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const file = e.dataTransfer.files?.[0]
        if (file) onFile(file)
      }}
      className={cn(
        'flex cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed px-6 py-12 text-center transition-colors',
        over ? 'border-brand bg-brand/5' : 'border-line bg-surface hover:border-gray-300',
      )}
    >
      <input
        ref={input}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onFile(file)
          e.target.value = ''
        }}
      />
      {busy ? (
        <span className="flex flex-col items-center gap-3 text-ink-soft">
          <span className="h-10 w-10 animate-pulse rounded-2xl bg-brand/20" />
          Reading the file…
        </span>
      ) : (
        <>
          <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand/10 text-brand-ink">{children ?? <Upload size={26} />}</span>
          <span className="text-base font-semibold">Drop a file here or tap to choose</span>
          <span className="mt-1 text-sm text-ink-soft">
            <FileText size={14} className="mr-1.5 inline-block align-[-2px]" />
            {hint}
          </span>
        </>
      )}
    </div>
  )
}
