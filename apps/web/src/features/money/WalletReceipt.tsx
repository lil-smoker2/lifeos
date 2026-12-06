import { formatCurrency } from '../../lib/currencies'
import type { ApiBudgetSnapshot } from '../../services/api'

type WalletReceiptProps = {
  budget: ApiBudgetSnapshot
  onEdit: () => void
}

/** The one wallet number, and exactly how the transactions produced it. */
export function WalletReceipt({ budget, onEdit }: WalletReceiptProps) {
  const code = budget.currency

  return (
    <section className="money-receipt" aria-label="Wallet balance">
      <div className="receipt-term">
        <span>Income</span>
        <strong>{formatCurrency(budget.income, code)}</strong>
      </div>
      <span className="receipt-op" aria-hidden="true">−</span>
      <div className="receipt-term">
        <span>Expenses</span>
        <strong>{formatCurrency(budget.expenses, code)}</strong>
      </div>
      <span className="receipt-op" aria-hidden="true">−</span>
      <div className="receipt-term">
        <span>Saved</span>
        <strong>{formatCurrency(budget.saved, code)}</strong>
      </div>
      <span className="receipt-op" aria-hidden="true">=</span>
      <button
        type="button"
        className="receipt-wallet"
        onClick={onEdit}
        aria-haspopup="dialog"
        aria-label={`Wallet, ${formatCurrency(budget.wallet, code)}. Click to add money or set the balance.`}
        title="Click to add money or set the balance"
      >
        <span>Wallet</span>
        <strong>{formatCurrency(budget.wallet, code)}</strong>
      </button>
    </section>
  )
}
