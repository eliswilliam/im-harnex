import { useEffect, useState, type JSX } from 'react'
import { Copy, Minus, Square, X } from 'lucide-react'
import { Wordmark } from './Logo'

export function TitleBar(): JSX.Element {
  const [maximized, setMaximized] = useState(false)

  useEffect(() => window.atelier.onWindowState(setMaximized), [])

  return (
    <header className="titlebar">
      <div className="titlebar-brand">
        <Wordmark />
      </div>
      <div className="titlebar-drag" />
      <div className="titlebar-controls">
        <button
          type="button"
          className="window-button"
          title="Réduire"
          aria-label="Réduire la fenêtre"
          onClick={() => void window.atelier.minimizeWindow()}
        >
          <Minus size={15} strokeWidth={1.8} />
        </button>
        <button
          type="button"
          className="window-button"
          title={maximized ? 'Restaurer' : 'Agrandir'}
          aria-label={maximized ? 'Restaurer la fenêtre' : 'Agrandir la fenêtre'}
          onClick={() => {
            void window.atelier.toggleMaximizeWindow().then(setMaximized)
          }}
        >
          {maximized ? (
            <Copy size={13} strokeWidth={1.8} />
          ) : (
            <Square size={12.5} strokeWidth={1.8} />
          )}
        </button>
        <button
          type="button"
          className="window-button window-button-close"
          title="Fermer"
          aria-label="Fermer la fenêtre"
          onClick={() => void window.atelier.closeWindow()}
        >
          <X size={16} strokeWidth={1.8} />
        </button>
      </div>
    </header>
  )
}
