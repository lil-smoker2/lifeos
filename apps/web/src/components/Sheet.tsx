import { useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'

type SheetProps = {
  open: boolean
  title: string
  description?: string
  variant?: 'drawer' | 'modal'
  size?: 'default' | 'wide'
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
}

/**
 * Shared overlay used for the transaction entry drawer, the distribution
 * editor and the budget tool dialogs.
 */
export function Sheet({
  open,
  title,
  description,
  variant = 'drawer',
  size = 'default',
  onClose,
  children,
  footer,
}: SheetProps) {
  useEffect(() => {
    if (!open) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="sheet-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className={`sheet ${variant} ${size === 'wide' ? 'wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header className="sheet-head">
          <div>
            <h2>{title}</h2>
            {description ? <p>{description}</p> : null}
          </div>
          <button className="icon-ghost" type="button" aria-label="Close" onClick={onClose}>
            <X size={17} />
          </button>
        </header>
        <div className="sheet-body">{children}</div>
        {footer ? <footer className="sheet-foot">{footer}</footer> : null}
      </section>
    </div>
  )
}
