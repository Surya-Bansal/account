import type { SplitMethod } from './types'
import { splitEvenly } from './money'

export interface PayerShare {
  profile_id: string
  /** cents */
  amount: number
}

export interface SplitInput {
  /** cents */
  amountCents: number
  participants: string[]
  method: SplitMethod
  /** Who fronted the money. Usually one person; several entries mean split payment. Must total `amountCents`. */
  payers: PayerShare[]
  /** Per-participant values for exact (cents), percent or shares. */
  values?: Record<string, number>
}

export interface CalculatedShare {
  profile_id: string
  /** cents */
  paid: number
  /** cents */
  owed: number
}

export const SPLIT_METHOD_LABELS: Record<SplitMethod, string> = {
  equal: 'equally',
  exact: 'by exact amounts',
  percent: 'by percentages',
  shares: 'by shares',
}

/** Returns a user-facing error, or null when the input is internally consistent. */
export function validateSplit(input: SplitInput, opts: { allowZeroPercent?: boolean } = {}): string | null {
  const { amountCents, participants, method, payers, values = {} } = input
  if (participants.length === 0) return 'Pick at least one person to split with.'
  if (amountCents < 0) return 'Amount cannot be negative.'
  const paidTotal = payers.reduce((s, p) => s + p.amount, 0)
  if (paidTotal !== amountCents) return 'The amounts paid must add up to the total.'
  if (payers.some((p) => !participants.includes(p.profile_id))) return 'Only people included in the expense can pay for it.'

  switch (method) {
    case 'equal':
      return null
    case 'exact': {
      const owed = participants.reduce((s, id) => s + Math.round(values[id] ?? 0), 0)
      if (owed !== amountCents) return 'The owed amounts must add up to the total.'
      if (participants.some((id) => (values[id] ?? 0) < 0)) return 'Owed amounts cannot be negative.'
      return null
    }
    case 'percent': {
      const total = participants.reduce((s, id) => s + (values[id] ?? 0), 0)
      if (Math.abs(total - 100) > 0.005) return 'Percentages must add up to 100%.'
      if (!opts.allowZeroPercent && participants.some((id) => (values[id] ?? 0) < 0)) return 'Percentages cannot be negative.'
      return null
    }
    case 'shares': {
      const total = participants.reduce((s, id) => s + (values[id] ?? 0), 0)
      if (total <= 0) return 'Give at least one person a share.'
      if (participants.some((id) => (values[id] ?? 0) < 0)) return 'Shares cannot be negative.'
      return null
    }
  }
}

/**
 * Works out how much each participant owes. Always allocates the exact total (no lost or
 * invented pennies): rounding leftovers go to the earliest participants.
 */
export function computeOwed(input: SplitInput): Record<string, number> {
  const { amountCents, participants, method, values = {} } = input
  const owed: Record<string, number> = {}
  if (method === 'equal') {
    splitEvenly(amountCents, participants.length).forEach((cents, i) => {
      owed[participants[i]!] = cents
    })
    return owed
  }
  if (method === 'exact') {
    participants.forEach((id) => {
      owed[id] = Math.round(values[id] ?? 0)
    })
    return owed
  }
  const weights = participants.map((id) => Math.max(0, values[id] ?? 0))
  const totalWeight = weights.reduce((s, w) => s + w, 0)
  let allocated = 0
  participants.forEach((id, i) => {
    const isLast = i === participants.length - 1
    const cents = isLast ? amountCents - allocated : totalWeight > 0 ? Math.floor((amountCents * weights[i]!) / totalWeight) : 0
    owed[id] = Math.max(0, cents)
    allocated += owed[id]!
  })
  return owed
}

/** Shares as stored on the expense: who paid what and who owes what. */
export function buildShares(input: SplitInput): CalculatedShare[] {
  const owed = computeOwed(input)
  return input.participants.map((profile_id) => ({
    profile_id,
    paid: input.payers.filter((p) => p.profile_id === profile_id).reduce((s, p) => s + p.amount, 0),
    owed: owed[profile_id] ?? 0,
  }))
}

/** Nice summary for list rows: "Surya paid $84.00 and split equally". */
export function defaultPayerValues(amountCents: number, payerId: string): PayerShare[] {
  return [{ profile_id: payerId, amount: amountCents }]
}
