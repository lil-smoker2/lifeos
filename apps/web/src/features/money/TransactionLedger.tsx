import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { formatCurrency } from '../../lib/currencies'
import type { ApiTxn, TxnCategory } from '../../services/api'
import { TXN_TYPE_LABEL, categoryLabel } from './categories'
import { formatTxnDate, signedAmount } from './useMoney'

type TransactionLedgerProps = {
  transactions: ApiTxn[]
  currency: string
  selectedId: string | null
  onSelect: (id: string) => void
  initialCategory?: TxnCategory | 'all'
}

const TYPE_OPTIONS = ['all', 'income', 'expense', 'savings'] as const
const CATEGORY_OPTIONS: TxnCategory[] = ['food', 'rent', 'transport', 'bills', 'other']

export function TransactionLedger({ transactions, currency, selectedId, onSelect, initialCategory = 'all' }: TransactionLedgerProps) {
  const [query, setQuery] = useState('')
  const [type, setType] = useState<(typeof TYPE_OPTIONS)[number]>('all')
  const [category, setCategory] = useState<string>(initialCategory)

  const rows = useMemo(() => {
    const term = query.trim().toLowerCase()
    return transactions.filter(txn => {
      if (term && !txn.label.toLowerCase().includes(term)) return false
      if (type !== 'all' && txn.type !== type) return false
      if (category === 'uncategorized') return txn.type === 'expense' && !txn.category
      if (category !== 'all' && txn.category !== category) return false
      return true
    })
  }, [transactions, query, type, category])

  return (
    <section className="money-panel money-ledger-panel" aria-label="Transactions">
      <header className="money-panel-head">
        <h2>Transactions</h2>
        <span className="money-count">{rows.length} records</span>
      </header>

      <div className="money-toolbar">
        <label className="money-search">
          <Search size={15} aria-hidden="true" />
          <input
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Search transactions"
            aria-label="Search transactions"
          />
        </label>
        <select value={type} onChange={event => setType(event.target.value as (typeof TYPE_OPTIONS)[number])} aria-label="Filter by type">
          {TYPE_OPTIONS.map(option => (
            <option key={option} value={option}>{option === 'all' ? 'All types' : TXN_TYPE_LABEL[option]}</option>
          ))}
        </select>
        <select value={category} onChange={event => setCategory(event.target.value)} aria-label="Filter by category">
          <option value="all">All categories</option>
          {CATEGORY_OPTIONS.map(key => (
            <option key={key} value={key}>{categoryLabel(key)}</option>
          ))}
          <option value="uncategorized">Uncategorized</option>
        </select>
      </div>

      {rows.length === 0 ? (
        <div className="money-empty">
          <p>No transactions match these filters.</p>
        </div>
      ) : (
        <div className="money-table-wrap">
          <table className="money-ledger">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Description</th>
                <th scope="col">Type</th>
                <th scope="col">Category</th>
                <th scope="col" className="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(txn => (
                <tr
                  key={txn.id}
                  className={txn.id === selectedId ? 'selected' : ''}
                  aria-selected={txn.id === selectedId}
                  tabIndex={0}
                  onClick={() => onSelect(txn.id)}
                  onKeyDown={event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      onSelect(txn.id)
                    }
                  }}
                >
                  <td className="money-date">{formatTxnDate(txn.date)}</td>
                  <td className="money-desc">{txn.label}</td>
                  <td><span className={`money-type ${txn.type}`}>{TXN_TYPE_LABEL[txn.type] ?? txn.type}</span></td>
                  <td className="money-cat">{txn.category ? categoryLabel(txn.category) : '—'}</td>
                  <td className={`num money-amount ${txn.type}`}>
                    {signedAmount(txn.type, txn.amount, currency, formatCurrency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
