import type { JSX } from 'react'
import type { PermissionDecision, PermissionRequest } from '@shared/types'
import { Check, ShieldAlert, ShieldCheck, X } from 'lucide-react'
import { DiffView } from './DiffView'
import { toolLabel } from '@/lib/utils'

interface PermissionCardProps {
  request: PermissionRequest
  onDecide: (requestId: string, decision: PermissionDecision) => void
}

function summarizeInput(input: Record<string, unknown>): Array<[string, string]> {
  const rows: Array<[string, string]> = []
  for (const [key, value] of Object.entries(input)) {
    if (['command', 'file_path', 'old_string', 'new_string', 'content', 'edits'].includes(key)) {
      continue
    }
    if (typeof value === 'string' && value.trim()) {
      rows.push([key, value.length > 160 ? `${value.slice(0, 160)}…` : value])
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      rows.push([key, String(value)])
    }
  }
  return rows.slice(0, 5)
}

export function PermissionCard({ request, onDecide }: PermissionCardProps): JSX.Element {
  const command = typeof request.input.command === 'string' ? request.input.command : null
  const description =
    typeof request.input.description === 'string' ? request.input.description : null
  const rows = summarizeInput(request.input)

  return (
    <section className="permission-card" aria-label="Demande d’autorisation">
      <header className="permission-head">
        <span className="permission-icon">
          <ShieldAlert size={18} />
        </span>
        <div className="permission-heading">
          <h3>{request.title}</h3>
          {request.detail && request.toolName !== 'Bash' ? (
            <p className="permission-detail" title={request.detail}>
              {request.detail}
            </p>
          ) : null}
        </div>
        <span className="permission-badge">{toolLabel(request.toolName)}</span>
      </header>

      <div className="permission-body">
        {command ? (
          <>
            {description ? <p className="permission-desc">{description}</p> : null}
            <pre className="permission-command">{command}</pre>
            <p className="permission-hint">
              Cette commande sera exécutée dans le dossier du projet.
            </p>
          </>
        ) : null}

        {request.diffs.map((diff) => (
          <DiffView key={`${diff.path}-${diff.hunks.length}`} diff={diff} />
        ))}

        {rows.length > 0 ? (
          <dl className="permission-fields">
            {rows.map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>

      <footer className="permission-actions">
        <button
          className="btn btn-ghost btn-deny"
          onClick={() => onDecide(request.requestId, 'deny')}
        >
          <X size={15} />
          Refuser
        </button>
        <div className="permission-actions-right">
          {request.allowAlways ? (
            <button
              className="btn btn-secondary"
              onClick={() => onDecide(request.requestId, 'allow-always')}
              title="Autoriser cette action et les suivantes du même type pendant cette conversation"
            >
              <ShieldCheck size={15} />
              Toujours autoriser
            </button>
          ) : null}
          <button
            className="btn btn-primary"
            onClick={() => onDecide(request.requestId, 'allow')}
          >
            <Check size={15} />
            Autoriser
          </button>
        </div>
      </footer>
    </section>
  )
}
