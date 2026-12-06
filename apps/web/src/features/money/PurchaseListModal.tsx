import { useState, type FormEvent } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Sheet } from '../../components/Sheet'
import { formatCurrency } from '../../lib/currencies'
import type { ApiBudgetItemOut } from '../../services/api'

type PurchaseListModalProps = {
  open: boolean
  currency: string
  items: ApiBudgetItemOut[]
  discretionary: number
  isAdding: boolean
  onClose: () => void
  onAdd: (input: { name: string; price: number }) => void
  onRemove: (id: string) => void
}

export function PurchaseListModal({
  open,
  currency,
  items,
  discretionary,
  isAdding,
  onClose,
  onAdd,
  onRemove,
}: PurchaseListModalProps) {
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    const cleanName = name.trim()
    const parsedPrice = Number(price)
    if (!cleanName || !Number.isFinite(parsedPrice) || parsedPrice < 0) return
    onAdd({ name: cleanName, price: parsedPrice })
    setName('')
    setPrice('')
  }

  return (
    <Sheet
      open={open}
      variant="modal"
      title="Purchase list"
      description="Items are marked affordable when they fit the unallocated amount."
      onClose={onClose}
      footer={<span className="money-total">Unallocated {formatCurrency(discretionary, currency)}</span>}
    >
      <form className="money-inline-form" onSubmit={submit}>
        <label className="money-field">
          <span>Item</span>
          <input value={name} onChange={event => setName(event.target.value)} placeholder="Running shoes" required />
        </label>
        <label className="money-field">
          <span>Price</span>
          <input type="number" min="0" step="0.01" value={price} onChange={event => setPrice(event.target.value)} placeholder="Price" required />
        </label>
        <button className="btn btn-primary" type="submit" disabled={isAdding}>
          <Plus size={15} aria-hidden="true" />
          Add
        </button>
      </form>

      {items.length === 0 ? (
        <p className="money-empty-line">No items yet.</p>
      ) : (
        <ul className="money-list">
          {items.map(item => (
            <li key={item.id}>
              <div>
                <strong>{item.name}</strong>
                <span>{formatCurrency(item.price, currency)}</span>
              </div>
              <span className={`money-affordability ${item.affordable ? 'ok' : 'over'}`}>
                {item.affordable
                  ? 'Affordable'
                  : `${formatCurrency(item.price - discretionary, currency)} short`}
              </span>
              <button className="icon-ghost" type="button" aria-label={`Remove ${item.name}`} onClick={() => onRemove(item.id)}>
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}
