// Receipt photos are shrunk in the browser before they are stored: a phone photo is 3–12 MB and
// far larger than a receipt needs, while 1600 px on the long edge as WebP stays crisply readable
// at roughly 100–400 KB.

export const RECEIPT_MAX_EDGE = 1600
export const RECEIPT_MAX_BYTES = 4_500_000
/** Photos already this small are kept exactly as they are — no second round of compression. */
const KEEP_ORIGINAL_UNDER_BYTES = 350_000
const START_QUALITY = 0.8

export interface ShrinkOptions {
  maxEdge?: number
  quality?: number
  maxBytes?: number
}

type ImageSource = ImageBitmap | HTMLImageElement

async function loadBitmap(file: Blob): Promise<ImageSource> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file)
    } catch {
      // Some browsers cannot decode this format here but can through an <img>; try that below.
    }
  }
  return new Promise<ImageSource>((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('unreadable'))
    }
    image.src = url
  })
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> =>
  new Promise((resolve) => canvas.toBlob(resolve, type, quality))

/**
 * Returns a photo small enough to store, with the same content: scaled to `maxEdge` on its longest
 * side and re-encoded as WebP (JPEG where the browser cannot make WebP).
 */
export async function shrinkReceipt(file: Blob, opts: ShrinkOptions = {}): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('A receipt has to be a photo (JPEG, PNG or WebP).')
  const maxEdge = opts.maxEdge ?? RECEIPT_MAX_EDGE
  const quality = opts.quality ?? START_QUALITY
  const maxBytes = opts.maxBytes ?? RECEIPT_MAX_BYTES

  let source: ImageSource
  try {
    source = await loadBitmap(file)
  } catch {
    throw new Error('This photo could not be read. Try a JPEG, or a screenshot of it.')
  }
  const width = source.width
  const height = source.height
  const scale = Math.min(1, maxEdge / Math.max(width, height))
  if (scale === 1 && file.size <= KEEP_ORIGINAL_UNDER_BYTES && file.type !== 'image/png') {
    if ('close' in source) source.close()
    return file
  }

  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser cannot resize photos.')
  // White behind the image, so a receipt with transparency does not come out black.
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  if ('close' in source) source.close()

  let out = (await toBlob(canvas, 'image/webp', quality)) ?? (await toBlob(canvas, 'image/jpeg', quality))
  if (!out) return file
  // Only when a limit asks for it: the same picture at a rougher setting, never a smaller size.
  for (const step of [0.7, 0.6, 0.5]) {
    if (out.size <= maxBytes) break
    out = (await toBlob(canvas, out.type, step)) ?? out
  }
  if (out.size > maxBytes) throw new Error('That receipt photo is too big to attach, even after shrinking. Try a tighter photo.')
  return out
}

/** "1.8 MB → 240 KB", to show what the shrinking did. */
export function sizeLabel(bytes: number): string {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1000))} KB`
}
