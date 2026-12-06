import { SlidersHorizontal } from 'lucide-react'
import { formatCurrency } from '../../lib/currencies'
import type { ApiBudgetSnapshot, TxnCategory } from '../../services/api'
import { ENVELOPE_BY_KEY } from './categories'

type EnvelopeTableProps = {
  budget: ApiBudgetSnapshot
  selectedKey: TxnCategory
  onSelect: (key: TxnCategory) => void
  onEditDistribution: () => void
  onOpenPurchases: () => void
}

export function EnvelopeTable({
  budget,
  selectedKey,
  onSelect,
  onEditDistribution,
  onOpenPurchases,
}: EnvelopeTableProps) {
  const code = budget.currency

  return (
    <section className="money-panel" aria-label="Budget envelopes">
      <header className="money-panel-head">
        <h2>Envelopes</h2>
        <button className="btn btn-ghost" type="button" onClick={onEditDistribution}>
          <SlidersHorizontal size={14} aria-hidden="true" />
          Edit distribution
        </button>
      </header>

      <div className="money-table-wrap">
        <table className="money-envelope-table">
          <thead>
            <tr>
              <th scope="col">Envelope</th>
              <th scope="col" className="num">Share</th>
              <th scope="col" className="num">Allocated</th>
              <th scope="col" className="num">Spent</th>
              <th scope="col" className="num">Left</th>
            </tr>
          </thead>
          <tbody>
            {budget.envelopes.map(envelope => {
              const meta = ENVELOPE_BY_KEY[envelope.key]
              const Icon = meta?.icon
              return (
                <tr
                  key={envelope.key}
                  className={envelope.key === selectedKey ? 'selected' : ''}
                  aria-selected={envelope.key === selectedKey}
                  tabIndex={0}
                  onClick={() => onSelect(envelope.key)}
                  onKeyDown={event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      onSelect(envelope.key)
                    }
                  }}
                >
                  <td>
                    <span className="money-envelope-name">
                      {Icon ? <Icon size={16} aria-hidden="true" /> : null}
                      {envelope.label}
                      {envelope.key === 'food' ? <em className="money-priority-chip">Priority</em> : null}
                    </span>
                    <small>{envelope.transactions} {envelope.transactions === 1 ? 'expense' : 'expenses'}</small>
                  </td>
                  <td className="num">{envelope.pct}%</td>
                  <td className="num">{formatCurrency(envelope.allocated, code)}</td>
                  <td className="num">{formatCurrency(envelope.spent, code)}</td>
                  <td className={`num ${envelope.left < 0 ? 'negative' : 'strong'}`}>{formatCurrency(envelope.left, code)}</td>
                </tr>
              )
            })}
            {budget.uncategorized_spent > 0 ? (
              <tr className="money-uncategorized">
                <td>
                  <span className="money-envelope-name">Uncategorized</span>
                  <small>Needs an envelope</small>
                </td>
                <td className="num">—</td>
                <td className="num">—</td>
                <td className="num">{formatCurrency(budget.uncategorized_spent, code)}</td>
                <td className="num">—</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <div className="money-reserve">
        <div className="money-reserve-item">
          <span>Savings reserve</span>
          <strong>{formatCurrency(budget.savings_reserve, code)}</strong>
          <small>{budget.distribution.savings}% of wallet · {formatCurrency(budget.savings_recorded, code)} recorded</small>
        </div>
        <div className="money-reserve-item">
          <span>Unallocated</span>
          <strong>{formatCurrency(budget.discretionary, code)}</strong>
          <small>{budget.distribution.unallocated}% of wallet</small>
        </div>
        <button className="btn btn-ghost money-reserve-action" type="button" onClick={onOpenPurchases}>
          Purchase list
        </button>
      </div>
    </section>
  )
}
