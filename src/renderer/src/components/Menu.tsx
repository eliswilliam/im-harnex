import {
  useEffect,
  useRef,
  useState,
  type JSX,
  type ReactNode
} from 'react'
import { ChevronDown } from 'lucide-react'

interface PopoverProps {
  open: boolean
  onClose: () => void
  children: ReactNode
  align?: 'left' | 'right'
  className?: string
}

function Popover({ open, onClose, children, align = 'left', className = '' }: PopoverProps): JSX.Element | null {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointer = (event: MouseEvent): void => {
      if (ref.current && !ref.current.parentElement?.contains(event.target as Node)) onClose()
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])

  if (!open) return null
  return (
    <div className={`popover popover-${align} ${className}`} role="menu" ref={ref}>
      {children}
    </div>
  )
}

export interface MenuOption<T> {
  value: T
  label: string
  description?: string
  icon?: ReactNode
  disabled?: boolean
}

interface SelectMenuProps<T> {
  value: T
  options: MenuOption<T>[]
  onChange: (value: T) => void
  trigger: ReactNode
  className?: string
  align?: 'left' | 'right'
  ariaLabel: string
  showChevron?: boolean
}

export function SelectMenu<T extends string | null>({
  value,
  options,
  onChange,
  trigger,
  className = '',
  align = 'left',
  ariaLabel,
  showChevron = true
}: SelectMenuProps<T>): JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <div className={`menu-wrap ${className}`}>
      <button
        type="button"
        className="menu-trigger"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ariaLabel}
      >
        {trigger}
        {showChevron ? <ChevronDown size={14} className="menu-chevron" /> : null}
      </button>
      <Popover open={open} onClose={() => setOpen(false)} align={align}>
        {options.map((option) => (
          <button
            type="button"
            key={String(option.value)}
            className={`menu-item${option.value === value ? ' is-selected' : ''}`}
            disabled={option.disabled}
            onClick={() => {
              onChange(option.value)
              setOpen(false)
            }}
            role="menuitemradio"
            aria-checked={option.value === value}
          >
            {option.icon ? <span className="menu-item-icon">{option.icon}</span> : null}
            <span className="menu-item-text">
              <span>{option.label}</span>
              {option.description ? <small>{option.description}</small> : null}
            </span>
            {option.value === value ? <span className="menu-check">✓</span> : null}
          </button>
        ))}
      </Popover>
    </div>
  )
}

export interface ActionMenuItem {
  label: string
  icon?: ReactNode
  onSelect: () => void
  danger?: boolean
  disabled?: boolean
}

interface ActionMenuProps {
  items: ActionMenuItem[]
  trigger: ReactNode
  ariaLabel: string
  align?: 'left' | 'right'
  className?: string
}

export function ActionMenu({
  items,
  trigger,
  ariaLabel,
  align = 'right',
  className = ''
}: ActionMenuProps): JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <div className={`menu-wrap ${className}`}>
      <button
        type="button"
        className="menu-trigger menu-trigger-icon"
        onClick={(event) => {
          event.stopPropagation()
          setOpen((v) => !v)
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ariaLabel}
      >
        {trigger}
      </button>
      <Popover open={open} onClose={() => setOpen(false)} align={align}>
        {items.map((item) => (
          <button
            type="button"
            key={item.label}
            className={`menu-item${item.danger ? ' menu-item-danger' : ''}`}
            disabled={item.disabled}
            onClick={(event) => {
              event.stopPropagation()
              setOpen(false)
              item.onSelect()
            }}
            role="menuitem"
          >
            {item.icon ? <span className="menu-item-icon">{item.icon}</span> : null}
            <span className="menu-item-text">
              <span>{item.label}</span>
            </span>
          </button>
        ))}
      </Popover>
    </div>
  )
}
