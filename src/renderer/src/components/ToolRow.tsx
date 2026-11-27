import type { JSX } from 'react'
import type { ToolState } from '@shared/types'
import {
  AlertTriangle,
  Bot,
  Check,
  ChevronRight,
  FilePen,
  FilePlus2,
  FileText,
  Globe,
  ListTodo,
  Loader2,
  Search,
  ShieldAlert,
  Terminal,
  Wrench,
  XCircle
} from 'lucide-react'
import { basename, formatDuration, toolLabel, toolTarget } from '@/lib/utils'

function ToolIcon({ name }: { name: string }): JSX.Element {
  const size = 14
  if (name === 'Bash') return <Terminal size={size} />
  if (name === 'Read') return <FileText size={size} />
  if (name === 'Write') return <FilePlus2 size={size} />
  if (name === 'Edit' || name === 'MultiEdit') return <FilePen size={size} />
  if (name === 'Glob' || name === 'Grep') return <Search size={size} />
  if (name === 'WebFetch' || name === 'WebSearch') return <Globe size={size} />
  if (name === 'TodoWrite') return <ListTodo size={size} />
  if (name === 'Agent' || name === 'Task') return <Bot size={size} />
  return <Wrench size={size} />
}

function StatusIcon({ tool }: { tool: ToolState }): JSX.Element {
  switch (tool.status) {
    case 'preparing':
    case 'running':
      return <Loader2 size={14} className="spin" />
    case 'awaiting-approval':
      return <ShieldAlert size={14} className="status-await" />
    case 'done':
      return <Check size={14} className="status-ok" />
    case 'error':
      return <AlertTriangle size={14} className="status-error" />
    case 'denied':
      return <XCircle size={14} className="status-denied" />
    default:
      return <Check size={14} />
  }
}

function statusLabel(tool: ToolState): string {
  switch (tool.status) {
    case 'preparing':
      return 'Préparation'
    case 'running':
      return 'En cours'
    case 'awaiting-approval':
      return 'En attente'
    case 'done':
      return tool.finishedAt ? formatDuration(tool.finishedAt - tool.startedAt) : 'Terminé'
    case 'error':
      return 'Erreur'
    case 'denied':
      return 'Refusé'
    default:
      return ''
  }
}

function scalarRows(input: Record<string, unknown>): Array<[string, string]> {
  const ignored = new Set([
    'content',
    'old_string',
    'new_string',
    'edits',
    'command',
    'description',
    'timeout'
  ])
  const rows: Array<[string, string]> = []
  for (const [key, value] of Object.entries(input)) {
    if (ignored.has(key)) continue
    if (typeof value === 'string' && value.trim()) rows.push([key, value])
    else if (typeof value === 'number' || typeof value === 'boolean') rows.push([key, String(value)])
    else if (Array.isArray(value) && value.every((v) => typeof v === 'string')) {
      rows.push([key, value.join(', ')])
    }
  }
  return rows.slice(0, 8)
}

function Output({ text, error }: { text: string; error?: boolean }): JSX.Element {
  const limit = 24_000
  const shown = text.length > limit ? `${text.slice(0, limit)}\n\n… sortie tronquée` : text
  return (
    <pre className={`tool-output${error ? ' tool-output-error' : ''}`}>{shown || '(vide)'}</pre>
  )
}

export function ToolRow({ tool }: { tool: ToolState }): JSX.Element {
  const input = tool.input ?? {}
  const target = toolTarget(tool.name, input)
  const command = typeof input.command === 'string' ? input.command : null
  const oldString = typeof input.old_string === 'string' ? input.old_string : null
  const newString = typeof input.new_string === 'string' ? input.new_string : null
  const filePath = typeof input.file_path === 'string' ? input.file_path : null
  const result = tool.result

  return (
    <details className={`tool-row tool-${tool.status}`}>
      <summary className="tool-summary">
        <ChevronRight size={13} className="tool-chevron" />
        <span className="tool-icon">
          <ToolIcon name={tool.name} />
        </span>
        <span className="tool-label">{toolLabel(tool.name)}</span>
        {target ? (
          <span className="tool-target" title={target}>
            {tool.name === 'Bash' ? target : target.length > 70 ? basename(target) : target}
          </span>
        ) : null}
        <span className={`tool-status tool-status-${tool.status}`}>
          <StatusIcon tool={tool} />
          <span>{statusLabel(tool)}</span>
        </span>
      </summary>

      <div className="tool-detail">
        {command ? (
          <div className="tool-field">
            <span className="tool-field-label">Commande</span>
            <pre className="tool-code">{command}</pre>
          </div>
        ) : null}

        {filePath ? (
          <div className="tool-field">
            <span className="tool-field-label">Fichier</span>
            <span className="tool-path">{filePath}</span>
          </div>
        ) : null}

        {oldString !== null && newString !== null ? (
          <div className="tool-edit-preview">
            <pre className="tool-removed">{oldString.slice(0, 4000)}</pre>
            <pre className="tool-added">{newString.slice(0, 4000)}</pre>
          </div>
        ) : null}

        {scalarRows(input).map(([key, value]) => (
          <div className="tool-field" key={key}>
            <span className="tool-field-label">{key}</span>
            <span className="tool-value">{value}</span>
          </div>
        ))}

        {result !== undefined ? (
          <div className="tool-field">
            <span className="tool-field-label">
              {tool.isError ? 'Erreur renvoyée' : 'Résultat'}
            </span>
            <Output text={result} error={tool.isError} />
          </div>
        ) : tool.status === 'running' || tool.status === 'preparing' ? (
          <p className="tool-waiting">Claude travaille…</p>
        ) : null}
      </div>
    </details>
  )
}
