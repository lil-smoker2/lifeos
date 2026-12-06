import { useQuery } from '@tanstack/react-query'
import { api } from '../../services/api'

/**
 * Read-only view of the budget snapshot for pages that need the unallocated
 * amount or the workspace currency. Editing happens on the Money page.
 */
export function useBudget() {
  const q = useQuery({ queryKey: ['budget'], queryFn: api.budget.get })
  return {
    ...q.data,
    isLoading: q.isLoading,
    error: q.error,
  }
}
