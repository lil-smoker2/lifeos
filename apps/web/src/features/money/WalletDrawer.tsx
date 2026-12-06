import { useState, type FormEvent } from 'react'
import { Check, Trash2 } from 'lucide-react'
import { Sheet } from '../../components/Sheet'
import { formatCurrency } from '../../lib/currencies'
import type { ApiBudgetSnapshot, WalletActionInput } from '../../services/api'

type WalletAction = 'add' | 'set' | 'clear'

type WalletDrawerProps = {
  open: boolean
  budget: ApiBudgetSnapshot
  isSaving: boolean
  onClose: () => void
  onAction: (input: WalletActionInput) => void
}

const ACTIONS: { key: WalletAction; label: string }[] = [
  { key: 'add', label: 'Add money' },
  { key: 'set', label: 'Set balance' },
  { key: 'clear', label: 'Clear' },
]

export function WalletDrawer({ open, budget, isSaving, onClose, onAction }: WalletDrawerProps) {
  const currency = budget.currency
  const [action, setAction] = useState<WalletAction>('add')
  const [amount, setAmount] = useState('')
  const [label, setLabel] = useState('')

  const parsed = Number(amount)
  const hasNumber = amount.trim() !== '' && Number.isFinite(parsed)

  const valid = action === 'clear'
    ? budget.wallet !== 0
    : action === 'add'
      ? hasNumber && parsed > 0
      : hasNumber && parsed >= 0

  const delta = action === 'clear'
    ? -budget.wallet
    : hasNumber
      ? action === 'set'
        ? parsed - budget.wallet
        : parsed
      : 0
  const newBalance = budget.wallet + delta

  function switchAction(next: WalletAction) {
    setAction(next)
    setAmount(next === 'set' ? String(budget.wallet) : '')
    setLabel('')
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!valid) return
    onAction({
      action,
      amount: action === 'clear' ? undefined : parsed,
      label: label.trim() || undefined,
    })
  }

  return (
    <Sheet
      open={open}
      title="Wallet"
      description="The wallet is the money left after income, expenses and savings. Changes here are recorded in Transactions."
      onClose={onClose}
      footer={
        <>
          <span className="money-total">
            New balance {formatCurrency(newBalance, currency)}
          </span>
          <button className="btn btn-ghost" type="button" onClick={onClose}>
            Cancel
          </button>
          <button
            className={`btn ${action === 'clear' ? 'danger' : 'btn-primary'}`}
            type="submit"
            form="wallet-form"
            disabled={!valid || isSaving}
          >
            {action === 'clear' ? <Trash2 size={15} aria-hidden="true" /> : <Check size={15} aria-hidden="true" />}
            {isSaving
              ? 'Saving…'
              : action === 'add'
                ? 'Add money'
                : action === 'set'
                  ? 'Set balance'
                  : 'Clear balance'}
          </button>
        </>
      }
    >
      <div className="money-wallet-current">
        <span>Money you have</span>
        <strong>{formatCurrency(budget.wallet, currency)}</strong>
      </div>

      <div className="money-segmented money-wallet-actions" role="group" aria-label="Wallet action">
        {ACTIONS.map(option => (
          <button
            key={option.key}
            type="button"
            className={option.key === action ? 'active' : ''}
            aria-pressed={option.key === action}
            onClick={() => switchAction(option.key)}
          >
            {option.label}
          </button>
        ))}
      </div>

      <form className="money-form" id="wallet-form" onSubmit={submit}>
        {action === 'clear' ? (
          <>
            <p className="money-wallet-warning">
              This records a {formatCurrency(Math.abs(budget.wallet), currency)} adjustment so the wallet reads zero.
              The entry stays in Transactions, where you can delete it.
            </p>
            {budget.wallet === 0 ? <p className="money-hint">The wallet is already at zero.</p> : null}
          </>
        ) : (
          <>
            <label className="money-field">
              <span>{action === 'set' ? 'New balance' : 'Amount to add'}</span>
              <span className="money-input-affix">
                <em>{currency}</em>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={amount}
                  onChange={event => setAmount(event.target.value)}
                  placeholder={action === 'set' ? '0.00' : 'Amount'}
                  autoFocus
                />
              </span>
            </label>

            <label className="money-field">
              <span>Note</span>
              <input
                value={label}
                onChange={event => setLabel(event.target.value)}
                placeholder={action === 'add' ? 'Wallet top-up' : 'Balance adjustment'}
              />
            </label>

            <div className="money-projection">
              <div>
                <span>Current</span>
                <strong>{formatCurrency(budget.wallet, currency)}</strong>
              </div>
              <div>
                <span>{delta < 0 ? 'Recorded as expense' : 'Recorded as income'}</span>
                <strong className={delta < 0 ? 'negative' : ''}>
                  {formatCurrency(Math.abs(delta), currency)}
                </strong>
              </div>
            </div>

            {action === 'add' && amount.trim() !== '' && !valid ? (
              <p className="money-error" role="alert">Enter an amount above zero.</p>
            ) : null}
            {action === 'set' && !valid ? (
              <p className="money-error" role="alert">Enter a balance of zero or more.</p>
            ) : null}
          </>
        )}
      </form>
    </Sheet>
  )
}
