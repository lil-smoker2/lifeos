import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  api,
  type DistributionInput,
  type NewSavedItem,
  type NewTxn,
  type SavedItemChanges,
  type WalletActionInput,
} from '../../services/api'

export type NewMoneyTransaction = NewTxn

/**
 * One data source for the Money workspace: the ledger, the derived wallet and
 * the envelope allocations all read the same transactions, so a new expense
 * moves the wallet and its envelope together.
 */
export function useMoney() {
  const qc = useQueryClient()

  const transactionsQ = useQuery({ queryKey: ['transactions'], queryFn: api.transactions.list })
  const budgetQ = useQuery({ queryKey: ['budget'], queryFn: api.budget.get })
  const savedItemsQ = useQuery({ queryKey: ['budget-saved-items'], queryFn: () => api.budget.savedItems() })

  const invalidateMoney = () => {
    qc.invalidateQueries({ queryKey: ['transactions'] })
    qc.invalidateQueries({ queryKey: ['budget'] })
    qc.invalidateQueries({ queryKey: ['summary'] })
  }

  const invalidateAll = () => {
    invalidateMoney()
    qc.invalidateQueries({ queryKey: ['budget-saved-items'] })
  }

  const createTransaction = useMutation({
    mutationFn: (input: NewMoneyTransaction) => api.transactions.create(input),
    onSuccess: invalidateMoney,
  })
  const removeTransaction = useMutation({
    mutationFn: (id: string) => api.transactions.remove(id),
    onSuccess: invalidateMoney,
  })
  const adjustWallet = useMutation({
    mutationFn: (input: WalletActionInput) => api.budget.adjustWallet(input),
    onSuccess: invalidateMoney,
  })
  const setCurrency = useMutation({
    mutationFn: (currency: string) => api.budget.setCurrency(currency),
    onSuccess: invalidateMoney,
  })
  const setDistribution = useMutation({
    mutationFn: (input: DistributionInput) => api.budget.setDistribution(input),
    onSuccess: invalidateAll,
  })
  const addItem = useMutation({
    mutationFn: (input: { name: string; price: number }) => api.budget.addItem(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['budget'] }),
  })
  const removeItem = useMutation({
    mutationFn: (id: string) => api.budget.removeItem(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['budget'] }),
  })
  const addSavedItem = useMutation({
    mutationFn: (input: NewSavedItem) => api.budget.addSavedItem(input),
    onSuccess: invalidateAll,
  })
  const updateSavedItem = useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: SavedItemChanges }) =>
      api.budget.updateSavedItem(id, changes),
    onSuccess: invalidateAll,
  })
  const removeSavedItem = useMutation({
    mutationFn: (id: string) => api.budget.removeSavedItem(id),
    onSuccess: invalidateAll,
  })
  const regenerateTimetable = useMutation({
    mutationFn: () => api.budget.regenerateTimetable(),
    onSuccess: invalidateMoney,
  })
  const aiGenerateTimetable = useMutation({
    mutationFn: () => api.budget.aiGenerateTimetable(),
    onSuccess: invalidateAll,
  })
  const eatTimetableEntry = useMutation({
    mutationFn: (id: string) => api.budget.eatTimetableEntry(id),
    onSuccess: invalidateMoney,
  })

  return {
    transactions: transactionsQ.data ?? [],
    budget: budgetQ.data,
    savedItems: savedItemsQ.data ?? [],
    isLoading: transactionsQ.isLoading || budgetQ.isLoading,
    error: transactionsQ.error ?? budgetQ.error,
    createTransaction,
    removeTransaction,
    adjustWallet,
    setCurrency,
    setDistribution,
    addItem,
    removeItem,
    addSavedItem,
    updateSavedItem,
    removeSavedItem,
    regenerateTimetable,
    aiGenerateTimetable,
    eatTimetableEntry,
  }
}

export function weeklyFoodEstimate(items: { weekly_cost: number; kind: string }[]): number {
  return items
    .filter(item => item.kind === 'food')
    .reduce((total, item) => total + item.weekly_cost, 0)
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

export function monthLabelFromIso(iso: string): string {
  const [year, month] = iso.split('-')
  const label = MONTH_NAMES[Number(month) - 1]
  return label ? `${label} ${year}` : iso
}

export function formatTxnDate(iso: string): string {
  const parsed = new Date(`${iso}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return iso
  return parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function signedAmount(
  type: string,
  amount: number,
  currency: string,
  format: (value: number, code: string) => string,
): string {
  return `${type === 'income' ? '+' : '−'}${format(amount, currency)}`
}
