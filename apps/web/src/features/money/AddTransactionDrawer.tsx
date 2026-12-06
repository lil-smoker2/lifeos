import { useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { Sheet } from '../../components/Sheet'
import { formatCurrency } from '../../lib/currencies'
import type { ApiBudgetSnapshot, TxnCategory } from '../../services/api'
import { ENVELOPES } from './categories'
import type { NewMoneyTransaction } from './useMoney'

type TransactionType = 'expense' | 'income' | 'savings'

type AddTransactionDrawerProps = {
  open: boolean
  budget: ApiBudgetSnapshot
  defaultCategory?: TxnCategory
  isSaving: boolean
  onClose: () => void
  onCreate: (input: NewMoneyTransaction) => void
}

const TYPES: TransactionType[] = ['expense', 'income', 'savings']

const TYPE_LABEL: Record<TransactionType, string> = {
  expense: 'Expense',
  income: 'Income',
  savings: 'Savings',
}

const SUBMIT_LABEL: Record<TransactionType, string> = {
  expense: 'Add expense',
  income: 'Add income',
  savings: 'Record savings transfer',
}

function todayIso() {
  return new Date().toISOString().slice(0, 10)
}

export function AddTransactionDrawer({
  open,
  budget,
  defaultCategory = 'food',
  isSaving,
  onClose,
  onCreate,
}: AddTransactionDrawerProps) {
  const [type, setType] = useState<TransactionType>('expense')
  const [label, setLabel] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayIso())
  const [category, setCategory] = useState<TxnCategory>(defaultCategory)
  const [error, setError] = useState('')

  const envelope = budget.envelopes.find(item => item.key === category)
  const parsedAmount = Number(amount)
  const projectedLeft =
    type === 'expense' && envelope && Number.isFinite(parsedAmount) && parsedAmount > 0
      ? envelope.left - parsedAmount
      : null

  function submit(event: FormEvent) {
    event.preventDefault()
    const cleanLabel = label.trim()
    const value = Number(amount)
    if (!cleanLabel) {
      setError('Add a description.')
      return
    }
    if (!Number.isFinite(value) || value <= 0) {
      setError('Enter an amount above zero.')
      return
    }
    setError('')
    onCreate({
      label: cleanLabel,
      amount: value,
      type,
      currency: budget.currency,
      category: type === 'expense' ? category : undefined,
      date,
    })
  }

  return (
    <Sheet
      open={open}
      title="Add transaction"
      description="Expenses are assigned to an envelope when you save."
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="submit" form="add-transaction-form" disabled={isSaving}>
            <Plus size={15} aria-hidden="true" />
            {isSaving ? 'Saving…' : SUBMIT_LABEL[type]}
          </button>
        </>
      }
    >
      <form className="money-form" id="add-transaction-form" onSubmit={submit}>
        <div className="money-segmented" role="group" aria-label="Transaction type">
          {TYPES.map(option => (
            <button
              key={option}
              type="button"
              className={option === type ? 'active' : ''}
              aria-pressed={option === type}
              onClick={() => setType(option)}
            >
              {TYPE_LABEL[option]}
            </button>
          ))}
        </div>

        <label className="money-field">
          <span>Description</span>
          <input
            value={label}
            onChange={event => setLabel(event.target.value)}
            placeholder="Groceries"
            autoFocus
            required
          />
        </label>

        <label className="money-field">
          <span>Amount</span>
          <span className="money-input-affix">
            <em>{budget.currency}</em>
            <input
              type="number"
              min="0"
              step="0.01"
              value={amount}
              onChange={event => setAmount(event.target.value)}
              placeholder="Amount"
              required
            />
          </span>
        </label>

        <label className="money-field">
          <span>Date</span>
          <input type="date" value={date} onChange={event => setDate(event.target.value)} required />
        </label>

        {type === 'expense' ? (
          <label className="money-field">
            <span>Category</span>
            <select value={category} onChange={event => setCategory(event.target.value as TxnCategory)} required>
              {ENVELOPES.map(item => (
                <option key={item.key} value={item.key}>{item.label}</option>
              ))}
            </select>
          </label>
        ) : null}

        {projectedLeft != null && envelope ? (
          <div className="money-projection" aria-live="polite">
            <div>
              <span>{envelope.label} left</span>
              <strong>{formatCurrency(envelope.left, budget.currency)}</strong>
            </div>
            <div>
              <span>After entry</span>
              <strong className={projectedLeft < 0 ? 'negative' : ''}>
                {formatCurrency(projectedLeft, budget.currency)}
              </strong>
            </div>
          </div>
        ) : null}

        {error ? <p className="money-error" role="alert">{error}</p> : null}
      </form>
    </Sheet>
  )
}
