import { ChevronRight, Trash2, Wallet } from 'lucide-react'
import { formatCurrency } from '../../lib/currencies'
import type { ApiBudgetSnapshot, ApiTxn, TxnCategory } from '../../services/api'
import { ENVELOPE_BY_KEY, TXN_TYPE_LABEL, categoryLabel } from './categories'
import { formatTxnDate } from './useMoney'

type TransactionInspectorProps = {
  transaction: ApiTxn | null
  budget: ApiBudgetSnapshot
  isDeleting: boolean
  onViewEnvelope: (category: TxnCategory) => void
  onDelete: (id: string) => void
}

export function TransactionInspector({
  transaction,
  budget,
  isDeleting,
  onViewEnvelope,
  onDelete,
}: TransactionInspectorProps) {
  if (!transaction) {
    return (
      <aside className="money-panel money-inspector" aria-label="Transaction details">
        <div className="money-empty money-empty-tall">
          <Wallet size={22} aria-hidden="true" />
          <p>Select a transaction to see the envelope it affects.</p>
        </div>
      </aside>
    )
  }

  const code = budget.currency
  const envelope = transaction.category
    ? budget.envelopes.find(item => item.key === transaction.category)
    : undefined
  const Icon = transaction.category
    ? ENVELOPE_BY_KEY[transaction.category as TxnCategory]?.icon ?? null
    : null

  return (
    <aside className="money-panel money-inspector" aria-label="Transaction details">
      <header className="money-panel-head">
        <h2>{transaction.label}</h2>
        <span className={`money-type ${transaction.type}`}>{TXN_TYPE_LABEL[transaction.type] ?? transaction.type}</span>
      </header>

      <dl className="money-fields">
        <div><dt>Date</dt><dd>{formatTxnDate(transaction.date)}</dd></div>
        <div><dt>Amount</dt><dd>{formatCurrency(transaction.amount, code)}</dd></div>
        <div><dt>Type</dt><dd>{TXN_TYPE_LABEL[transaction.type] ?? transaction.type}</dd></div>
        <div><dt>Category</dt><dd>{transaction.category ? categoryLabel(transaction.category) : '—'}</dd></div>
      </dl>

      {transaction.type === 'expense' && envelope ? (
        <section className="money-envelope-facts" aria-label={`${envelope.label} envelope`}>
          <h3>
            {Icon ? <Icon size={15} aria-hidden="true" /> : null}
            {envelope.label} envelope
          </h3>
          <dl className="money-fields">
            <div><dt>Allocated</dt><dd>{formatCurrency(envelope.allocated, budget.currency)}</dd></div>
            <div><dt>Spent</dt><dd>{formatCurrency(envelope.spent, budget.currency)}</dd></div>
            <div><dt>Left</dt><dd className={envelope.left < 0 ? 'negative' : 'strong'}>{formatCurrency(envelope.left, budget.currency)}</dd></div>
          </dl>
        </section>
      ) : null}

      {transaction.type === 'savings' ? (
        <section className="money-envelope-facts" aria-label="Savings reserve">
          <h3>Savings reserve</h3>
          <dl className="money-fields">
            <div><dt>Reserved</dt><dd>{formatCurrency(budget.savings_reserve, budget.currency)}</dd></div>
            <div><dt>Recorded</dt><dd>{formatCurrency(budget.savings_recorded, budget.currency)}</dd></div>
          </dl>
        </section>
      ) : null}

      <div className="money-inspector-actions">
        {transaction.type === 'expense' && transaction.category ? (
          <button className="btn btn-ghost" type="button" onClick={() => onViewEnvelope(transaction.category as TxnCategory)}>
            View {categoryLabel(transaction.category)} budget
            <ChevronRight size={14} aria-hidden="true" />
          </button>
        ) : null}
        <button
          className="btn btn-ghost money-danger"
          type="button"
          disabled={isDeleting}
          onClick={() => onDelete(transaction.id)}
        >
          <Trash2 size={14} aria-hidden="true" />
          Delete transaction
        </button>
      </div>
    </aside>
  )
}
