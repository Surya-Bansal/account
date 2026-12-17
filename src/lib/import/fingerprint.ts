import { normalizeDescriptor } from './normalize'

/**
 * Identifies a statement line across re-uploads and overlapping date ranges:
 * date + amount + normalised merchant. Two different files that contain the same
 * transaction produce the same fingerprint.
 */
export async function fingerprint(input: { date: string | null; amountCents: number; description: string }): Promise<string> {
  const description = normalizeDescriptor(input.description).full
  const data = new TextEncoder().encode(`${input.date ?? ''}|${input.amountCents}|${description}`)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** One digest for many lines at once, keeping order. */
export async function fingerprints(inputs: { date: string | null; amountCents: number; description: string }[]): Promise<string[]> {
  return Promise.all(inputs.map(fingerprint))
}
