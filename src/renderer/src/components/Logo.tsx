import type { JSX } from 'react'

interface MarkProps {
  size?: number
  className?: string
}

export function Mark({ size = 28, className }: MarkProps): JSX.Element {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="9" fill="currentColor" />
      <path
        d="M9 10.3V21.7"
        stroke="#fff"
        strokeWidth="2.15"
        strokeLinecap="round"
      />
      <path
        d="M14.2 21.7V10.6L19 17.2L23.8 10.6V21.7"
        stroke="#fff"
        strokeWidth="2.15"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function Wordmark(): JSX.Element {
  return (
    <div className="wordmark">
      <Mark size={26} className="wordmark-mark" />
      <span className="wordmark-text">Im Harnex</span>
    </div>
  )
}
