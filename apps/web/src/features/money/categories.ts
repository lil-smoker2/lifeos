import { Bus, Ellipsis, House, ReceiptText, Utensils, type LucideIcon } from 'lucide-react'
import type { TxnCategory } from '../../services/api'

export type EnvelopeKey = TxnCategory

type EnvelopeMeta = {
  key: EnvelopeKey
  label: string
  icon: LucideIcon
}

export const ENVELOPES: EnvelopeMeta[] = [
  { key: 'food', label: 'Food', icon: Utensils },
  { key: 'rent', label: 'Rent', icon: House },
  { key: 'transport', label: 'Transport', icon: Bus },
  { key: 'bills', label: 'Bills', icon: ReceiptText },
  { key: 'other', label: 'Other', icon: Ellipsis },
]

export const ENVELOPE_BY_KEY = Object.fromEntries(
  ENVELOPES.map(envelope => [envelope.key, envelope]),
) as Record<EnvelopeKey, EnvelopeMeta>

export function categoryLabel(category: string): string {
  return ENVELOPE_BY_KEY[category as EnvelopeKey]?.label ?? 'Uncategorized'
}

export const TXN_TYPE_LABEL: Record<string, string> = {
  income: 'Income',
  expense: 'Expense',
  savings: 'Savings',
}
