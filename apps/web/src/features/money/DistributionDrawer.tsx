import { useState, type FormEvent } from 'react'
import { Check } from 'lucide-react'
import { Sheet } from '../../components/Sheet'
import { formatCurrency } from '../../lib/currencies'
import type { ApiBudgetSnapshot, DistributionInput } from '../../services/api'

type DistributionDrawerProps = {
  open: boolean
  budget: ApiBudgetSnapshot
  foodRequired: number
  isSaving: boolean
  onClose: () => void
  onSave: (input: DistributionInput) => void
}

type Field = { key: keyof DistributionInput; label: string }

const FIELDS: Field[] = [
  { key: 'food_pct', label: 'Food' },
  { key: 'rent_pct', label: 'Rent' },
  { key: 'transport_pct', label: 'Transport' },
  { key: 'bills_pct', label: 'Bills' },
  { key: 'other_pct', label: 'Other' },
  { key: 'savings_pct', label: 'Savings reserve' },
]

const MIN_FOOD_PCT = 15

export function DistributionDrawer({ open, budget, foodRequired, isSaving, onClose, onSave }: DistributionDrawerProps) {
  const [values, setValues] = useState<Record<string, string>>(() => ({
    food_pct: String(budget.distribution.food),
    rent_pct: String(budget.distribution.rent),
    transport_pct: String(budget.distribution.transport),
    bills_pct: String(budget.distribution.bills),
    other_pct: String(budget.distribution.other),
    savings_pct: String(budget.distribution.savings),
  }))

  const numbers = FIELDS.reduce<Record<string, number>>((accumulator, field) => {
    const parsed = Number(values[field.key] ?? 0)
    accumulator[field.key] = Number.isFinite(parsed) ? parsed : 0
    return accumulator
  }, {})

  const total = FIELDS.reduce((sum, field) => sum + (numbers[field.key] ?? 0), 0)
  const unallocated = 100 - total
  // Food is funded first: the share may not fall below the week's food cost.
  const foodFloorPct = budget.wallet > 0 && foodRequired > 0
    ? Math.min(100, Math.ceil((foodRequired / budget.wallet) * 100))
    : MIN_FOOD_PCT
  const requiredFoodPct = Math.max(MIN_FOOD_PCT, foodFloorPct)
  const foodTooLow = (numbers.food_pct ?? 0) < requiredFoodPct
  const overAllocated = total > 100
  const invalid = foodTooLow || overAllocated

  function submit(event: FormEvent) {
    event.preventDefault()
    if (invalid) return
    onSave({
      food_pct: numbers.food_pct ?? 0,
      rent_pct: numbers.rent_pct ?? 0,
      transport_pct: numbers.transport_pct ?? 0,
      bills_pct: numbers.bills_pct ?? 0,
      other_pct: numbers.other_pct ?? 0,
      savings_pct: numbers.savings_pct ?? 0,
    })
  }

  return (
    <Sheet
      open={open}
      title="Edit distribution"
      description="Shares are percentages of the wallet. Whatever is left over stays unallocated."
      onClose={onClose}
      footer={
        <>
          <span className={`money-total ${invalid ? 'negative' : ''}`}>{total}% allocated</span>
          <button className="btn btn-ghost" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="submit" form="distribution-form" disabled={invalid || isSaving}>
            <Check size={15} aria-hidden="true" />
            {isSaving ? 'Applying…' : 'Apply distribution'}
          </button>
        </>
      }
    >
      <form className="money-form" id="distribution-form" onSubmit={submit}>
        <div className="money-share-grid">
          {FIELDS.map(field => (
            <label className="money-field" key={field.key}>
              <span>{field.label}</span>
              <span className="money-input-affix">
                <input
                  type="number"
                  min={field.key === 'food_pct' ? requiredFoodPct : 0}
                  max="100"
                  step="1"
                  value={values[field.key] ?? ''}
                  onChange={event => setValues(current => ({ ...current, [field.key]: event.target.value }))}
                  aria-label={`${field.label} percent`}
                />
                <em>%</em>
              </span>
            </label>
          ))}
        </div>

        <div className="money-projection">
          <div>
            <span>Unallocated</span>
            <strong className={unallocated < 0 ? 'negative' : ''}>{unallocated}%</strong>
          </div>
          <div>
            <span>Unallocated amount</span>
            <strong>{formatCurrency((budget.wallet * unallocated) / 100, budget.currency)}</strong>
          </div>
        </div>

        {foodRequired > 0 ? (
          <p className="money-hint">
            Food is funded first: {formatCurrency(foodRequired, budget.currency)} a week needs at least {requiredFoodPct}% of this wallet.
          </p>
        ) : null}
        {foodTooLow ? (
          <p className="money-error" role="alert">
            {foodRequired > 0
              ? `Food needs at least ${requiredFoodPct}% to cover a week of food.`
              : `Food cannot go below ${MIN_FOOD_PCT}%.`}
          </p>
        ) : null}
        {overAllocated ? <p className="money-error" role="alert">Total cannot exceed 100%.</p> : null}
      </form>
    </Sheet>
  )
}
