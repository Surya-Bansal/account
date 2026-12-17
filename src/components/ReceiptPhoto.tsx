import { useEffect, useState } from 'react'
import { useApp } from '../lib/store/AppStore'
import { cn } from '../lib/cn'

/**
 * A stored receipt photo. Cloud receipts are fetched through a short-lived link, so a grey
 * placeholder shows until the picture is ready. `onReady` gets the link for showing it larger.
 */
export function ReceiptImage({ path, className = '', onReady }: { path: string; className?: string; onReady?: (src: string) => void }) {
  const { receiptUrl } = useApp()
  const [src, setSrc] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setSrc(null)
    void receiptUrl(path).then((url) => {
      if (!active) return
      setSrc(url)
      if (url) onReady?.(url)
    })
    return () => {
      active = false
    }
  }, [path, receiptUrl])

  if (!src) return <div className={cn('animate-pulse rounded-xl bg-gray-100', className)} aria-hidden="true" />
  return <img src={src} alt="Receipt" className={className} />
}
