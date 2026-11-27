import type {
  ChatMessage,
  ContentBlock,
  ConversationSnapshot,
  ConversationSummary,
  ToolState
} from '@shared/types'
import { stripAttachmentBlock } from '@shared/attachments'
import { log } from './logger'
import { loadSdk } from './sdk'

function textFromContent(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .map((block) => {
      if (!block || typeof block !== 'object') return ''
      const record = block as Record<string, unknown>
      if (record.type === 'text' && typeof record.text === 'string') return record.text
      if (record.type === 'tool_result') return textFromContent(record.content)
      return ''
    })
    .filter(Boolean)
    .join('\n')
}

/** Texte lisible d'un titre ou d'un aperçu, sans le bloc des pièces jointes. */
function cleanText(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const clean = stripAttachmentBlock(value).replace(/\s+/g, ' ').trim()
  return clean || null
}

function normalizeTitle(value: unknown): string {
  const clean = cleanText(value)
  if (!clean) return 'Nouvelle conversation'
  return clean.length > 90 ? `${clean.slice(0, 90).trimEnd()}…` : clean
}

export async function listConversations(projectPath: string): Promise<ConversationSummary[]> {
  const { listSessions } = await loadSdk()
  try {
    const sessions = await listSessions({ dir: projectPath, limit: 300 })
    return sessions.map((session) => ({
      id: session.sessionId,
      title: normalizeTitle(session.customTitle ?? session.summary ?? session.firstPrompt),
      preview: cleanText(session.firstPrompt),
      createdAt: session.createdAt ?? session.lastModified,
      updatedAt: session.lastModified,
      gitBranch: session.gitBranch
    }))
  } catch (err) {
    log('Impossible de lister les conversations', err)
    return []
  }
}

interface ParsedTranscript {
  messages: ChatMessage[]
  tools: ToolState[]
}

export function parseTranscript(rawMessages: unknown[]): ParsedTranscript {
  const messages: ChatMessage[] = []
  const tools: ToolState[] = []
  const toolsById = new Map<string, ToolState>()
  let order = 0

  for (const raw of rawMessages) {
    if (!raw || typeof raw !== 'object') continue
    const entry = raw as Record<string, unknown>
    if (entry.parent_tool_use_id) continue
    const role = entry.type === 'assistant' ? 'assistant' : entry.type === 'user' ? 'user' : null
    if (!role) continue

    const message = entry.message as Record<string, unknown> | undefined
    if (!message) continue
    const content = message.content
    const id = typeof entry.uuid === 'string' ? entry.uuid : `msg-${order++}`
    const at = order
    order += 1

    if (role === 'user') {
      const blocks: ContentBlock[] = []
      if (typeof content === 'string') {
        blocks.push({ type: 'text', text: content })
      } else if (Array.isArray(content)) {
        for (const block of content) {
          if (!block || typeof block !== 'object') continue
          const record = block as Record<string, unknown>
          if (record.type === 'text' && typeof record.text === 'string') {
            blocks.push({ type: 'text', text: record.text })
          } else if (record.type === 'tool_result') {
            const toolUseId = String(record.tool_use_id ?? '')
            const tool = toolsById.get(toolUseId)
            if (tool) {
              tool.result = textFromContent(record.content)
              tool.isError = record.is_error === true
              tool.status = tool.isError ? 'error' : 'done'
              tool.finishedAt = at
            }
          }
        }
      }
      if (blocks.length > 0) {
        messages.push({ id, role: 'user', blocks, at })
      }
      continue
    }

    const blocks: ContentBlock[] = []
    if (Array.isArray(content)) {
      for (const block of content) {
        if (!block || typeof block !== 'object') continue
        const record = block as Record<string, unknown>
        if (record.type === 'text' && typeof record.text === 'string') {
          if (record.text.trim()) blocks.push({ type: 'text', text: record.text })
        } else if (record.type === 'thinking' && typeof record.thinking === 'string') {
          blocks.push({ type: 'thinking', text: record.thinking })
        } else if (record.type === 'tool_use' && typeof record.name === 'string') {
          const toolUseId = String(record.id ?? `tool-${order++}`)
          const input = (record.input as Record<string, unknown>) ?? {}
          blocks.push({ type: 'tool_use', id: toolUseId, name: record.name, input })
          const tool: ToolState = {
            toolUseId,
            messageId: id,
            name: record.name,
            input,
            status: 'done',
            startedAt: at
          }
          tools.push(tool)
          toolsById.set(toolUseId, tool)
        }
      }
    } else if (typeof content === 'string' && content.trim()) {
      blocks.push({ type: 'text', text: content })
    }

    if (blocks.length > 0) {
      messages.push({ id, role: 'assistant', blocks, at })
    }
  }

  // Un appel d'outil sans résultat peut être le dernier d'une session
  // interrompue : on l'affiche comme terminé sans résultat.
  for (const tool of tools) {
    if (tool.status === 'done' && tool.result === undefined) tool.status = 'done'
  }

  return { messages, tools }
}

export async function loadConversation(
  projectPath: string,
  sessionId: string
): Promise<ConversationSnapshot> {
  const { getSessionMessages } = await loadSdk()
  let messages: ChatMessage[] = []
  let tools: ToolState[] = []
  try {
    const raw = await getSessionMessages(sessionId, { dir: projectPath })
    const parsed = parseTranscript(raw as unknown[])
    messages = parsed.messages
    tools = parsed.tools
  } catch (err) {
    log('Impossible de lire la conversation', sessionId, err)
  }

  return {
    id: sessionId,
    sessionId,
    projectPath,
    messages,
    tools,
    permissions: []
  }
}

export async function deleteConversation(projectPath: string, sessionId: string): Promise<void> {
  const { deleteSession } = await loadSdk()
  try {
    await deleteSession(sessionId, { dir: projectPath })
  } catch (err) {
    log('Impossible de supprimer la conversation', sessionId, err)
    throw err
  }
}

export async function renameConversation(
  projectPath: string,
  sessionId: string,
  title: string
): Promise<void> {
  const { renameSession } = await loadSdk()
  try {
    await renameSession(sessionId, title, { dir: projectPath })
  } catch (err) {
    log('Impossible de renommer la conversation', sessionId, err)
    throw err
  }
}
