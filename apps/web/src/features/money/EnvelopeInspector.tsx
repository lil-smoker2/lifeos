import { ChevronRight } from 'lucide-react'
import { formatCurrency } from '../../lib/currencies'
import type { ApiBudgetSnapshot, ApiEnvelope, ApiFoodTimetableOut, ApiSavedItemOut, TxnCategory } from '../../services/api'
import { ENVELOPE_BY_KEY } from './categories'
import { weeklyFoodEstimate } from './useMoney'

type EnvelopeInspectorProps = {
  envelope: ApiEnvelope
  budget: ApiBudgetSnapshot
  savedItems: ApiSavedItemOut[]
  timetable: ApiFoodTimetableOut[]
  onViewTransactions: (key: TxnCategory) => void
  onOpenItems: () => void
  onOpenTimetable: () => void
}

export function EnvelopeInspector({
  envelope,
  budget,
  savedItems,
  timetable,
  onViewTransactions,
  onOpenItems,
  onOpenTimetable,
}: EnvelopeInspectorProps) {
  const code = budget.currency
  const meta = ENVELOPE_BY_KEY[envelope.key]
  const Icon = meta?.icon
  const isFood = envelope.key === 'food'
  const estimate = weeklyFoodEstimate(savedItems)
  const menuTotal = timetable.reduce((total, entry) => total + entry.cost, 0)

  return (
    <aside className="money-panel money-inspector" aria-label={`${envelope.label} details`}>
      <header className="money-envelope-head">
        <span className="money-envelope-badge">
          {Icon ? <Icon size={16} aria-hidden="true" /> : null}
        </span>
        <div>
          <h2>{envelope.label}</h2>
          <p>{envelope.pct}% of wallet</p>
        </div>
      </header>

      <dl className="money-fields money-fields-lg">
        <div><dt>Allocated</dt><dd>{formatCurrency(envelope.allocated, code)}</dd></div>
        <div><dt>Spent</dt><dd>{formatCurrency(envelope.spent, code)}</dd></div>
        <div><dt>Left</dt><dd className={envelope.left < 0 ? 'negative' : 'strong'}>{formatCurrency(envelope.left, code)}</dd></div>
      </dl>

      {isFood ? (
        <section className="money-food-plan" aria-label="Food plan">
          <h3>Food plan</h3>
          <dl className="money-fields">
            <div><dt>Weekly food estimate</dt><dd>{formatCurrency(estimate, code)}</dd></div>
            <div><dt>Menu total</dt><dd>{formatCurrency(menuTotal, code)}</dd></div>
            <div><dt>Meals</dt><dd>{timetable.length}</dd></div>
          </dl>
          <p className={`money-coverage ${budget.food_shortfall > 0 ? 'over' : 'ok'}`}>
            {budget.food_shortfall > 0
              ? `${formatCurrency(budget.food_shortfall, code)} short of a week of food`
              : 'Covers a week of food'}
          </p>
        </section>
      ) : null}

      <div className="money-inspector-actions">
        {isFood ? (
          <>
            <button className="btn btn-ghost" type="button" onClick={onOpenItems}>
              Items
              <ChevronRight size={14} aria-hidden="true" />
            </button>
            <button className="btn btn-ghost" type="button" onClick={onOpenTimetable}>
              Weekly timetable
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          </>
        ) : null}
        <button className="btn btn-ghost" type="button" onClick={() => onViewTransactions(envelope.key)}>
          View {envelope.label} transactions
          <ChevronRight size={14} aria-hidden="true" />
        </button>
      </div>
    </aside>
  )
}
