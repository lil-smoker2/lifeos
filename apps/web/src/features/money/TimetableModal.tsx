import { Check, RefreshCw } from 'lucide-react'
import { Sheet } from '../../components/Sheet'
import { formatCurrency } from '../../lib/currencies'
import type { ApiFoodTimetableOut } from '../../services/api'

type TimetableModalProps = {
  open: boolean
  currency: string
  timetable: ApiFoodTimetableOut[]
  isRegenerating: boolean
  isGenerating: boolean
  onClose: () => void
  onRegenerate: () => void
  onAiGenerate: () => void
  onEat: (id: string) => void
}

const DAYS = [
  { index: 0, label: 'Mon' },
  { index: 1, label: 'Tue' },
  { index: 2, label: 'Wed' },
  { index: 3, label: 'Thu' },
  { index: 4, label: 'Fri' },
  { index: 5, label: 'Sat' },
  { index: 6, label: 'Sun' },
]

const MEALS = ['breakfast', 'lunch', 'supper'] as const

export function TimetableModal({
  open,
  currency,
  timetable,
  isRegenerating,
  isGenerating,
  onClose,
  onRegenerate,
  onAiGenerate,
  onEat,
}: TimetableModalProps) {
  const total = timetable.reduce((sum, entry) => sum + entry.cost, 0)
  const busy = isRegenerating || isGenerating

  return (
    <Sheet
      open={open}
      variant="modal"
      size="wide"
      title="Weekly timetable"
      description="Meals are chosen from your saved food items, and each meal is priced from the item it serves."
      onClose={onClose}
      footer={
        <>
          <span className="money-total">{timetable.length} meals · {formatCurrency(total, currency)}</span>
          <button className="btn btn-ghost" type="button" onClick={onAiGenerate} disabled={busy}>
            Weekly menu
          </button>
          <button className="btn btn-primary" type="button" onClick={onRegenerate} disabled={busy}>
            <RefreshCw size={15} aria-hidden="true" />
            {busy ? 'Rebuilding…' : 'Regenerate'}
          </button>
        </>
      }
    >
      {timetable.length === 0 ? (
        <div className="money-empty money-empty-tall">
          <p>No meals yet. Save food items with their prices under Items, then regenerate the menu.</p>
        </div>
      ) : null}

      <div className="money-table-wrap" hidden={timetable.length === 0}>
        <table className="money-timetable">
          <thead>
            <tr>
              <th scope="col">Day</th>
              {MEALS.map(meal => <th scope="col" key={meal}>{meal}</th>)}
              <th scope="col" className="num">Total</th>
            </tr>
          </thead>
          <tbody>
            {DAYS.map(day => {
              const entries = timetable.filter(entry => entry.day_of_week === day.index)
              const dayTotal = entries.reduce((sum, entry) => sum + entry.cost, 0)
              return (
                <tr key={day.label}>
                  <th scope="row">{day.label}</th>
                  {MEALS.map(meal => {
                    const entry = entries.find(item => item.meal_type === meal)
                    if (!entry) return <td key={meal} className="muted">—</td>
                    return (
                      <td key={meal} className={entry.eaten ? 'eaten' : ''}>
                        <span>{entry.meal}</span>
                        <small>{formatCurrency(entry.cost, currency)}</small>
                        <button
                          className={`money-eat ${entry.eaten ? 'done' : ''}`}
                          type="button"
                          aria-label={entry.eaten ? `${entry.meal} already eaten` : `Mark ${entry.meal} eaten`}
                          aria-pressed={entry.eaten}
                          disabled={entry.eaten}
                          onClick={() => onEat(entry.id)}
                        >
                          <Check size={13} aria-hidden="true" />
                        </button>
                      </td>
                    )
                  })}
                  <td className="num">{formatCurrency(dayTotal, currency)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Sheet>
  )
}
