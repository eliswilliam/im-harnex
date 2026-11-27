import type { ConversationSummary } from '@shared/types'

export function newId(): string {
  try {
    return crypto.randomUUID()
  } catch {
    return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`
  }
}

export function basename(filePath: string): string {
  const clean = filePath.replace(/[\\/]+$/, '')
  const index = Math.max(clean.lastIndexOf('\\'), clean.lastIndexOf('/'))
  return index >= 0 ? clean.slice(index + 1) : clean
}

export function shortenPath(filePath: string, max = 64): string {
  if (filePath.length <= max) return filePath
  const parts = filePath.split(/[\\/]/)
  if (parts.length <= 2) return `…${filePath.slice(-(max - 1))}`
  return `${parts[0]}${parts[1] ? '\\' : ''}…\\${parts.slice(-2).join('\\')}`
}

const relativeFormatter = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' })

export function relativeTime(timestamp: number): string {
  const diff = Date.now() - timestamp
  const minutes = Math.round(diff / 60_000)
  if (minutes < 1) return 'à l’instant'
  if (minutes < 60) return relativeFormatter.format(-minutes, 'minute')
  const hours = Math.round(minutes / 60)
  if (hours < 24) return relativeFormatter.format(-hours, 'hour')
  const days = Math.round(hours / 24)
  if (days < 7) return relativeFormatter.format(-days, 'day')
  const weeks = Math.round(days / 7)
  if (weeks < 5) return relativeFormatter.format(-weeks, 'week')
  const months = Math.round(days / 30)
  if (months < 12) return relativeFormatter.format(-months, 'month')
  return relativeFormatter.format(-Math.round(days / 365), 'year')
}

export function formatDuration(ms: number): string {
  if (!ms || ms < 1000) return `${Math.max(1, Math.round(ms / 1000))} s`
  const seconds = Math.round(ms / 1000)
  if (seconds < 60) return `${seconds} s`
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return rest ? `${minutes} min ${rest} s` : `${minutes} min`
}

export function formatCost(usd: number | null): string | null {
  if (usd === null || usd === undefined) return null
  if (usd === 0) return '0 $'
  if (usd < 0.01) return `${(usd * 100).toFixed(2)} ¢`
  return `${usd.toFixed(usd < 1 ? 3 : 2)} $`
}

export type ConversationGroup = { label: string; items: ConversationSummary[] }

export function groupConversations(conversations: ConversationSummary[]): ConversationGroup[] {
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000
  const weekAgo = startOfToday - 6 * 24 * 60 * 60 * 1000
  const monthAgo = startOfToday - 30 * 24 * 60 * 60 * 1000

  const groups: ConversationGroup[] = [
    { label: 'Aujourd’hui', items: [] },
    { label: 'Hier', items: [] },
    { label: '7 derniers jours', items: [] },
    { label: '30 derniers jours', items: [] },
    { label: 'Plus ancien', items: [] }
  ]

  for (const conversation of conversations) {
    const time = conversation.updatedAt
    if (time >= startOfToday) groups[0].items.push(conversation)
    else if (time >= startOfYesterday) groups[1].items.push(conversation)
    else if (time >= weekAgo) groups[2].items.push(conversation)
    else if (time >= monthAgo) groups[3].items.push(conversation)
    else groups[4].items.push(conversation)
  }

  return groups.filter((group) => group.items.length > 0)
}

export const TOOL_LABELS: Record<string, string> = {
  Bash: 'Commande',
  Edit: 'Modification',
  MultiEdit: 'Modification',
  Write: 'Création',
  Read: 'Lecture',
  Glob: 'Fichiers',
  Grep: 'Recherche',
  WebFetch: 'Page web',
  WebSearch: 'Recherche web',
  TodoWrite: 'Tâches',
  Agent: 'Sous-agent',
  Task: 'Sous-agent',
  NotebookEdit: 'Notebook'
}

export function toolLabel(name: string): string {
  if (name.startsWith('mcp__')) return 'Outil externe'
  return TOOL_LABELS[name] ?? name
}

export function toolTarget(name: string, input: Record<string, unknown>): string | null {
  const file = input.file_path ?? input.notebook_path
  if (typeof file === 'string') return basename(file)
  if (name === 'Bash' && typeof input.command === 'string') return input.command
  if (name === 'Grep' && typeof input.pattern === 'string') return input.pattern
  if (name === 'Glob' && typeof input.pattern === 'string') return input.pattern
  if (name === 'WebFetch' && typeof input.url === 'string') return input.url
  if (name === 'WebSearch' && typeof input.query === 'string') return input.query
  if ((name === 'Agent' || name === 'Task') && typeof input.description === 'string') {
    return input.description
  }
  return null
}

export function truncate(value: string, max = 140): string {
  const clean = value.replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max).trimEnd()}…` : clean
}

export function titleFromText(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length > 60 ? `${clean.slice(0, 60).trimEnd()}…` : clean || 'Nouvelle conversation'
}
