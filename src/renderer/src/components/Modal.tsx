import { useEffect, useRef, type JSX, type ReactNode } from 'react'
import { X } from 'lucide-react'

interface ModalProps {
  title: string
  subtitle?: string
  children: ReactNode
  onClose: () => void
  width?: number
  footer?: ReactNode
  dismissable?: boolean
}

export function Modal({
  title,
  subtitle,
  children,
  onClose,
  width = 580,
  footer,
  dismissable = true
}: ModalProps): JSX.Element {
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && dismissable) onClose()
    }
    window.addEventListener('keydown', handler)
    const previous = document.activeElement as HTMLElement | null
    panelRef.current?.focus()
    return () => {
      window.removeEventListener('keydown', handler)
      previous?.focus?.()
    }
  }, [onClose, dismissable])

  return (
    <div className="modal-overlay" onMouseDown={(event) => {
      if (event.target === event.currentTarget && dismissable) onClose()
    }}>
      <div
        className="modal-panel"
        style={{ width }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={panelRef}
      >
        <header className="modal-header">
          <div>
            <h2>{title}</h2>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          {dismissable ? (
            <button className="icon-button" onClick={onClose} aria-label="Fermer">
              <X size={18} />
            </button>
          ) : null}
        </header>
        <div className="modal-body">{children}</div>
        {footer ? <footer className="modal-footer">{footer}</footer> : null}
      </div>
    </div>
  )
}
