import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { CURRENCIES, formatCurrency } from '../lib/currencies'
import type { TxnCategory } from '../services/api'
import { useMoney, monthLabelFromIso, type NewMoneyTransaction } from '../features/money/useMoney'
import { WalletReceipt } from '../features/money/WalletReceipt'
import { TransactionLedger } from '../features/money/TransactionLedger'
import { TransactionInspector } from '../features/money/TransactionInspector'
import { EnvelopeTable } from '../features/money/EnvelopeTable'
import { EnvelopeInspector } from '../features/money/EnvelopeInspector'
import { AddTransactionDrawer } from '../features/money/AddTransactionDrawer'
import { DistributionDrawer } from '../features/money/DistributionDrawer'
import { ItemsModal } from '../features/money/ItemsModal'
import { WalletDrawer } from '../features/money/WalletDrawer'
import { TimetableModal } from '../features/money/TimetableModal'
import { PurchaseListModal } from '../features/money/PurchaseListModal'

type MoneyTab = 'transactions' | 'budget'

export function MoneyPage() {
  const money = useMoney()
  const budget = money.budget

  const [searchParams, setSearchParams] = useSearchParams()
  const tab: MoneyTab = searchParams.get('tab') === 'budget' ? 'budget' : 'transactions'

  const [selectedTxnId, setSelectedTxnId] = useState<string | null>(null)
  const [selectedEnvelope, setSelectedEnvelope] = useState<TxnCategory>('food')
  const [ledgerCategory, setLedgerCategory] = useState<TxnCategory | 'all'>('all')
  const [addOpen, setAddOpen] = useState(false)
  const [addCategory, setAddCategory] = useState<TxnCategory>('food')
  const [walletOpen, setWalletOpen] = useState(false)
  const [distributionOpen, setDistributionOpen] = useState(false)
  const [itemsOpen, setItemsOpen] = useState(false)
  const [timetableOpen, setTimetableOpen] = useState(false)
  const [purchasesOpen, setPurchasesOpen] = useState(false)

  const selectedTransaction = useMemo(
    () => money.transactions.find(txn => txn.id === selectedTxnId) ?? null,
    [money.transactions, selectedTxnId],
  )
  const activeEnvelope = budget?.envelopes.find(envelope => envelope.key === selectedEnvelope) ?? budget?.envelopes[0]

  // Label the workspace by the month of the newest record rather than today,
  // so the header never claims a period the ledger has no entries in.
  const newestDate = money.transactions[0]?.date
  const periodLabel = newestDate ? monthLabelFromIso(newestDate) : null

  function changeTab(next: MoneyTab) {
    const params = new URLSearchParams(searchParams)
    if (next === 'budget') params.set('tab', 'budget')
    else params.delete('tab')
    setSearchParams(params, { replace: true })
  }

  function openEnvelope(key: TxnCategory) {
    setSelectedEnvelope(key)
    changeTab('budget')
  }

  function openTransactionsFor(key: TxnCategory) {
    setLedgerCategory(key)
    changeTab('transactions')
  }

  function showAllTransactions() {
    setLedgerCategory('all')
    changeTab('transactions')
  }

  function startTransaction(category: TxnCategory = 'food') {
    setAddCategory(category)
    setAddOpen(true)
  }

  function createTransaction(input: NewMoneyTransaction) {
    money.createTransaction.mutate(input, {
      onSuccess: created => {
        setAddOpen(false)
        setSelectedTxnId(created.id)
        showAllTransactions()
      },
    })
  }

  function deleteTransaction(id: string) {
    money.removeTransaction.mutate(id, {
      onSuccess: () => setSelectedTxnId(null),
    })
  }

  if (money.error && !budget) {
    return (
      <div className="page">
        <section className="card">
          <h2>Money is unavailable</h2>
          <p className="note">The API could not be reached. Start the LifeOS API and try again.</p>
        </section>
      </div>
    )
  }

  if (!budget) {
    return (
      <div className="page money-page" aria-busy="true">
        <div className="money-receipt money-receipt-skeleton" />
        <div className="money-grid">
          <div className="money-panel money-skeleton" />
          <div className="money-panel money-skeleton" />
        </div>
      </div>
    )
  }

  return (
    <div className="page money-page">
      <header className="money-head">
        <h1>Money</h1>
        <div className="money-controls">
          {periodLabel ? <span className="money-period">{periodLabel}</span> : null}
          <label className="money-currency">
            <span className="sr-only">Workspace currency</span>
            <select
              value={budget.currency}
              onChange={event => money.setCurrency.mutate(event.target.value)}
              disabled={money.setCurrency.isPending}
            >
              {CURRENCIES.map(option => (
                <option key={option.code} value={option.code}>{option.code}</option>
              ))}
            </select>
          </label>
          <button className="btn btn-primary" type="button" onClick={() => startTransaction(selectedEnvelope)}>
            <Plus size={15} aria-hidden="true" />
            Add transaction
          </button>
        </div>
      </header>

      <WalletReceipt budget={budget} onEdit={() => setWalletOpen(true)} />

      <div className="money-tabs" role="tablist" aria-label="Money views">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'transactions'}
          className={tab === 'transactions' ? 'active' : ''}
          onClick={showAllTransactions}
        >
          Transactions
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'budget'}
          className={tab === 'budget' ? 'active' : ''}
          onClick={() => changeTab('budget')}
        >
          Budget
        </button>
      </div>

      {tab === 'transactions' ? (
        <div className="money-grid" role="tabpanel" aria-label="Transactions">
          <TransactionLedger
            key={ledgerCategory}
            transactions={money.transactions}
            currency={budget.currency}
            selectedId={selectedTxnId}
            onSelect={setSelectedTxnId}
            initialCategory={ledgerCategory}
          />
          <TransactionInspector
            transaction={selectedTransaction}
            budget={budget}
            isDeleting={money.removeTransaction.isPending}
            onViewEnvelope={openEnvelope}
            onDelete={deleteTransaction}
          />
        </div>
      ) : (
        <div className="money-grid" role="tabpanel" aria-label="Budget">
          <EnvelopeTable
            budget={budget}
            selectedKey={activeEnvelope?.key ?? 'food'}
            onSelect={setSelectedEnvelope}
            onEditDistribution={() => setDistributionOpen(true)}
            onOpenPurchases={() => setPurchasesOpen(true)}
          />
          {activeEnvelope ? (
            <EnvelopeInspector
              envelope={activeEnvelope}
              budget={budget}
              savedItems={money.savedItems}
              timetable={budget.timetable}
              onViewTransactions={openTransactionsFor}
              onOpenItems={() => setItemsOpen(true)}
              onOpenTimetable={() => setTimetableOpen(true)}
            />
          ) : null}
        </div>
      )}

      {budget.uncategorized_spent > 0 ? (
        <p className="money-note">
          {formatCurrency(budget.uncategorized_spent, budget.currency)} of expenses have no envelope yet. Open the transaction and pick a category.
        </p>
      ) : null}

      {addOpen ? (
        <AddTransactionDrawer
          open
          budget={budget}
          defaultCategory={addCategory}
          isSaving={money.createTransaction.isPending}
          onClose={() => setAddOpen(false)}
          onCreate={createTransaction}
        />
      ) : null}

      {walletOpen ? (
        <WalletDrawer
          open
          budget={budget}
          isSaving={money.adjustWallet.isPending}
          onClose={() => setWalletOpen(false)}
          onAction={input =>
            money.adjustWallet.mutate(input, { onSuccess: () => setWalletOpen(false) })
          }
        />
      ) : null}

      {distributionOpen ? (
        <DistributionDrawer
          open
          budget={budget}
          foodRequired={budget.food_required}
          isSaving={money.setDistribution.isPending}
          onClose={() => setDistributionOpen(false)}
          onSave={input =>
            money.setDistribution.mutate(input, { onSuccess: () => setDistributionOpen(false) })
          }
        />
      ) : null}

      {itemsOpen ? (
        <ItemsModal
          open
          currency={budget.currency}
          items={money.savedItems}
          isAdding={money.addSavedItem.isPending}
          isUpdating={money.updateSavedItem.isPending}
          onClose={() => setItemsOpen(false)}
          onAdd={input => money.addSavedItem.mutate(input)}
          onUpdate={(id, changes) => money.updateSavedItem.mutate({ id, changes })}
          onRemove={id => money.removeSavedItem.mutate(id)}
        />
      ) : null}

      {timetableOpen ? (
        <TimetableModal
          open
          currency={budget.currency}
          timetable={budget.timetable}
          isRegenerating={money.regenerateTimetable.isPending}
          isGenerating={money.aiGenerateTimetable.isPending}
          onClose={() => setTimetableOpen(false)}
          onRegenerate={() => money.regenerateTimetable.mutate()}
          onAiGenerate={() => money.aiGenerateTimetable.mutate()}
          onEat={id => money.eatTimetableEntry.mutate(id)}
        />
      ) : null}

      {purchasesOpen ? (
        <PurchaseListModal
          open
          currency={budget.currency}
          items={budget.items}
          discretionary={budget.discretionary}
          isAdding={money.addItem.isPending}
          onClose={() => setPurchasesOpen(false)}
          onAdd={input => money.addItem.mutate(input)}
          onRemove={id => money.removeItem.mutate(id)}
        />
      ) : null}
    </div>
  )
}
