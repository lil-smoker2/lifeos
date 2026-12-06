import { useState, type FormEvent } from 'react'
import { Pencil, Plus, Shirt, Trash2, Utensils, type LucideIcon } from 'lucide-react'
import { Sheet } from '../../components/Sheet'
import { formatCurrency } from '../../lib/currencies'
import type {
  ApiSavedItemOut,
  MealSlot,
  NewSavedItem,
  SavedItemChanges,
  SavedItemKind,
} from '../../services/api'
import { weeklyFoodEstimate } from './useMoney'

type ItemsModalProps = {
  open: boolean
  currency: string
  items: ApiSavedItemOut[]
  isAdding: boolean
  isUpdating: boolean
  onClose: () => void
  onAdd: (input: NewSavedItem) => void
  onUpdate: (id: string, changes: SavedItemChanges) => void
  onRemove: (id: string) => void
}

const KINDS: { key: SavedItemKind; label: string; icon: LucideIcon }[] = [
  { key: 'food', label: 'Food', icon: Utensils },
  { key: 'clothes', label: 'Clothes', icon: Shirt },
]

const DEFAULT_UNIT: Record<SavedItemKind, string> = {
  food: 'kg',
  clothes: 'piece',
}

const MEAL_SLOTS: { key: MealSlot; label: string }[] = [
  { key: 'any', label: 'Any meal' },
  { key: 'breakfast', label: 'Breakfast' },
  { key: 'lunch', label: 'Lunch' },
  { key: 'supper', label: 'Supper' },
]

const MEAL_SLOT_LABEL: Record<MealSlot, string> = {
  any: 'Any meal',
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  supper: 'Supper',
}

type EditDraft = {
  name: string
  price: string
  unit: string
  quantity: string
  mealSlot: MealSlot
}

export function ItemsModal({
  open,
  currency,
  items,
  isAdding,
  isUpdating,
  onClose,
  onAdd,
  onUpdate,
  onRemove,
}: ItemsModalProps) {
  const [kind, setKind] = useState<SavedItemKind>('food')
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [unit, setUnit] = useState(DEFAULT_UNIT.food)
  const [quantity, setQuantity] = useState('1')
  const [mealSlot, setMealSlot] = useState<MealSlot>('any')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState<EditDraft>({
    name: '',
    price: '',
    unit: '',
    quantity: '1',
    mealSlot: 'any',
  })

  function startEdit(item: ApiSavedItemOut) {
    setEditingId(item.id)
    setDraft({
      name: item.name,
      price: String(item.price),
      unit: item.unit,
      quantity: String(item.quantity_per_week),
      mealSlot: item.meal_slot,
    })
  }

  function saveEdit(event: FormEvent, item: ApiSavedItemOut) {
    event.preventDefault()
    const cleanName = draft.name.trim()
    const parsedPrice = Number(draft.price)
    if (!cleanName || !Number.isFinite(parsedPrice) || parsedPrice < 0) return

    const changes: SavedItemChanges = {
      name: cleanName,
      price: parsedPrice,
      unit: draft.unit.trim() || DEFAULT_UNIT[item.kind],
    }
    if (item.kind === 'food') {
      const parsedQuantity = Number(draft.quantity)
      if (!Number.isFinite(parsedQuantity) || parsedQuantity < 0) return
      changes.quantity_per_week = parsedQuantity
      changes.meal_slot = draft.mealSlot
    }
    onUpdate(item.id, changes)
    setEditingId(null)
  }

  const visible = items.filter(item => item.kind === kind)
  const isFood = kind === 'food'

  function switchKind(next: SavedItemKind) {
    setKind(next)
    setUnit(DEFAULT_UNIT[next])
    setQuantity('1')
    setMealSlot('any')
    setEditingId(null)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const cleanName = name.trim()
    const parsedPrice = Number(price)
    const parsedQuantity = Number(quantity)
    if (!cleanName || !Number.isFinite(parsedPrice) || parsedPrice < 0) return
    if (!Number.isFinite(parsedQuantity) || parsedQuantity < 0) return
    onAdd({
      name: cleanName,
      price: parsedPrice,
      unit: unit.trim() || DEFAULT_UNIT[kind],
      quantity_per_week: isFood ? parsedQuantity : 1,
      kind,
      meal_slot: isFood ? mealSlot : 'any',
    })
    setName('')
    setPrice('')
    setQuantity('1')
    setMealSlot('any')
  }

  return (
    <Sheet
      open={open}
      variant="modal"
      title="Saved items"
      description="Save what you buy with its price. Food items build the weekly menu; clothes are kept for reference."
      onClose={onClose}
      footer={
        <span className="money-total">
          {isFood
            ? `Weekly food estimate ${formatCurrency(weeklyFoodEstimate(items), currency)}`
            : `${visible.length} ${visible.length === 1 ? 'item' : 'items'} saved`}
        </span>
      }
    >
      <div className="money-segmented money-kind-tabs" role="group" aria-label="Item kind">
        {KINDS.map(option => {
          const Icon = option.icon
          return (
            <button
              key={option.key}
              type="button"
              className={option.key === kind ? 'active' : ''}
              aria-pressed={option.key === kind}
              onClick={() => switchKind(option.key)}
            >
              <Icon size={14} aria-hidden="true" />
              {option.label}
            </button>
          )
        })}
      </div>

      <form className="money-inline-form money-items-form" onSubmit={submit}>
        <label className="money-field">
          <span>Item</span>
          <input
            value={name}
            onChange={event => setName(event.target.value)}
            placeholder={isFood ? 'Chai' : 'T-shirt'}
            required
          />
        </label>
        <label className="money-field">
          <span>Price</span>
          <input type="number" min="0" step="0.01" value={price} onChange={event => setPrice(event.target.value)} placeholder="Price" required />
        </label>
        <label className="money-field money-field-sm">
          <span>Unit</span>
          <input value={unit} onChange={event => setUnit(event.target.value)} placeholder={DEFAULT_UNIT[kind]} />
        </label>
        {isFood ? (
          <label className="money-field money-field-sm">
            <span>Qty / week</span>
            <input type="number" min="0" step="0.1" value={quantity} onChange={event => setQuantity(event.target.value)} required />
          </label>
        ) : null}
        {isFood ? (
          <label className="money-field money-field-sm">
            <span>Meal</span>
            <select value={mealSlot} onChange={event => setMealSlot(event.target.value as MealSlot)}>
              {MEAL_SLOTS.map(option => (
                <option key={option.key} value={option.key}>{option.label}</option>
              ))}
            </select>
          </label>
        ) : null}
        <button className="btn btn-primary" type="submit" disabled={isAdding}>
          <Plus size={15} aria-hidden="true" />
          Save
        </button>
      </form>

      {visible.length === 0 ? (
        <p className="money-empty-line">
          {isFood ? 'No food items saved yet. Add chai, rice, sukuma or anything you eat.' : 'No clothes saved yet.'}
        </p>
      ) : (
        <ul className="money-list">
          {visible.map(item => {
            if (editingId === item.id) {
              return (
                <li key={item.id} className="money-item-editing">
                  <form className="money-item-edit" onSubmit={event => saveEdit(event, item)}>
                    <label className="money-field">
                      <span>Item</span>
                      <input
                        value={draft.name}
                        onChange={event => setDraft(current => ({ ...current, name: event.target.value }))}
                        autoFocus
                        required
                      />
                    </label>
                    <label className="money-field">
                      <span>Price</span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={draft.price}
                        onChange={event => setDraft(current => ({ ...current, price: event.target.value }))}
                        required
                      />
                    </label>
                    <label className="money-field money-field-sm">
                      <span>Unit</span>
                      <input
                        value={draft.unit}
                        onChange={event => setDraft(current => ({ ...current, unit: event.target.value }))}
                      />
                    </label>
                    {item.kind === 'food' ? (
                      <label className="money-field money-field-sm">
                        <span>Qty / week</span>
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={draft.quantity}
                          onChange={event => setDraft(current => ({ ...current, quantity: event.target.value }))}
                          required
                        />
                      </label>
                    ) : null}
                    {item.kind === 'food' ? (
                      <label className="money-field money-field-sm">
                        <span>Meal</span>
                        <select
                          value={draft.mealSlot}
                          onChange={event => setDraft(current => ({ ...current, mealSlot: event.target.value as MealSlot }))}
                        >
                          {MEAL_SLOTS.map(option => (
                            <option key={option.key} value={option.key}>{option.label}</option>
                          ))}
                        </select>
                      </label>
                    ) : null}
                    <div className="money-item-edit-actions">
                      <button className="btn btn-ghost" type="button" onClick={() => setEditingId(null)}>
                        Cancel
                      </button>
                      <button className="btn btn-primary" type="submit" disabled={isUpdating}>
                        Save
                      </button>
                    </div>
                  </form>
                </li>
              )
            }

            return (
              <li key={item.id}>
                <div>
                  <strong>{item.name}</strong>
                  <span>
                    {formatCurrency(item.price, currency)}/{item.unit}
                    {item.kind === 'food' ? ` × ${item.quantity_per_week}` : ''}
                  </span>
                </div>
                {item.kind === 'food' ? (
                  <span className="money-slot-chip">{MEAL_SLOT_LABEL[item.meal_slot]}</span>
                ) : null}
                {item.kind === 'food' ? (
                  <strong>{formatCurrency(item.weekly_cost, currency)}/wk</strong>
                ) : (
                  <span>{item.unit}</span>
                )}
                <button
                  className="icon-ghost money-edit"
                  type="button"
                  aria-label={`Edit ${item.name}`}
                  onClick={() => startEdit(item)}
                >
                  <Pencil size={15} />
                </button>
                <button className="icon-ghost" type="button" aria-label={`Remove ${item.name}`} onClick={() => onRemove(item.id)}>
                  <Trash2 size={15} />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Sheet>
  )
}
