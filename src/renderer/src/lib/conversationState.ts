import type {
  ChatMessage,
  ContentBlock,
  ConversationSnapshot,
  EngineEvent,
  PermissionRequest,
  ToolState
} from '@shared/types'
import { newId } from './utils'

export interface Notice {
  id: string
  level: 'info' | 'warning' | 'error'
  message: string
  at: number
}

export interface ResultInfo {
  isError: boolean
  durationMs: number
  costUsd: number | null
  numTurns: number | null
  error: string | null
  at: number
}

export interface ConversationUiState {
  id: string
  projectPath: string
  sessionId: string | null
  model: string | null
  loaded: boolean
  messages: ChatMessage[]
  tools: Record<string, ToolState>
  permissions: Record<string, PermissionRequest>
  streamingId: string | null
  status: 'idle' | 'thinking' | 'working'
  busy: boolean
  result: ResultInfo | null
  notices: Notice[]
}

export function createConversationState(id: string, projectPath: string): ConversationUiState {
  return {
    id,
    projectPath,
    sessionId: null,
    model: null,
    loaded: false,
    messages: [],
    tools: {},
    permissions: {},
    streamingId: null,
    status: 'idle',
    busy: false,
    result: null,
    notices: []
  }
}

export function hydrateConversation(
  state: ConversationUiState,
  snapshot: ConversationSnapshot
): ConversationUiState {
  const tools: Record<string, ToolState> = {}
  for (const tool of snapshot.tools) tools[tool.toolUseId] = tool
  const permissions: Record<string, PermissionRequest> = {}
  for (const permission of snapshot.permissions) permissions[permission.requestId] = permission
  return {
    ...state,
    id: snapshot.id,
    projectPath: snapshot.projectPath,
    sessionId: snapshot.sessionId,
    loaded: true,
    messages: snapshot.messages,
    tools,
    permissions,
    status: 'idle',
    busy: false
  }
}

export function appendUserMessage(
  state: ConversationUiState,
  text: string,
  id: string = newId()
): ConversationUiState {
  const message: ChatMessage = {
    id,
    role: 'user',
    blocks: [{ type: 'text', text }],
    at: Date.now()
  }
  return {
    ...state,
    messages: [...state.messages, message],
    busy: true,
    status: 'thinking',
    result: null
  }
}

function clearStreaming(state: ConversationUiState): ConversationUiState {
  if (!state.streamingId) return state
  const streamingId = state.streamingId
  return {
    ...state,
    streamingId: null,
    messages: state.messages.map((message) =>
      message.id === streamingId ? { ...message, streaming: false } : message
    )
  }
}

function ensureStreamingMessage(
  state: ConversationUiState,
  messageId: string
): ConversationUiState {
  if (state.messages.some((message) => message.id === messageId)) return state
  let messages = state.messages
  if (state.streamingId && state.streamingId !== messageId) {
    messages = messages.filter((message) => message.id !== state.streamingId)
  }
  const message: ChatMessage = {
    id: messageId,
    role: 'assistant',
    blocks: [],
    at: Date.now(),
    streaming: true
  }
  return {
    ...state,
    streamingId: messageId,
    messages: [...messages, message]
  }
}

function updateBlock(
  state: ConversationUiState,
  messageId: string,
  index: number,
  updater: (block: ContentBlock | undefined) => ContentBlock
): ConversationUiState {
  const withMessage = ensureStreamingMessage(state, messageId)
  return {
    ...withMessage,
    messages: withMessage.messages.map((message) => {
      if (message.id !== messageId) return message
      const blocks = [...message.blocks]
      while (blocks.length < index) blocks.push({ type: 'text', text: '' })
      blocks[index] = updater(blocks[index])
      return { ...message, blocks }
    })
  }
}

function toolStatusForPermission(
  permissions: Record<string, PermissionRequest>,
  toolUseId: string
): ToolState['status'] | null {
  for (const permission of Object.values(permissions)) {
    if (permission.toolUseId === toolUseId && permission.status === 'pending') {
      return 'awaiting-approval'
    }
  }
  return null
}

export function applyEngineEvent(
  state: ConversationUiState,
  event: EngineEvent
): ConversationUiState {
  switch (event.kind) {
    case 'init':
      return {
        ...state,
        sessionId: event.sessionId,
        model: event.model,
        loaded: true
      }

    case 'user_message': {
      if (state.messages.some((message) => message.id === event.id)) return state
      return {
        ...state,
        messages: [
          ...state.messages,
          {
            id: event.id,
            role: 'user',
            blocks: [{ type: 'text', text: event.text }],
            at: event.at
          }
        ]
      }
    }

    case 'stream_start': {
      const next = ensureStreamingMessage(state, event.id)
      if (next.streamingId !== event.id) {
        return { ...next, streamingId: event.id }
      }
      return next
    }

    case 'stream_block': {
      return updateBlock(state, event.messageId, event.index, (existing) => {
        if (event.block.type === 'text') {
          if (existing?.type === 'text') return { ...existing, text: event.block.text }
          return { type: 'text', text: event.block.text }
        }
        if (event.block.type === 'thinking') {
          if (existing?.type === 'thinking') return { ...existing, text: event.block.text }
          return { type: 'thinking', text: event.block.text }
        }
        if (existing?.type === 'tool_use') return existing
        return {
          type: 'tool_use',
          id: event.block.id,
          name: event.block.name,
          input: {}
        }
      })
    }

    case 'stream_delta': {
      if (event.deltaType === 'input_json') return state
      return updateBlock(state, event.messageId, event.index, (existing) => {
        const type = event.deltaType === 'thinking' ? 'thinking' : 'text'
        if (existing && existing.type === type) {
          return { ...existing, text: existing.text + event.text }
        }
        if (existing && existing.type === 'tool_use') return existing
        return { type, text: event.text }
      })
    }

    case 'stream_stop':
      return state

    case 'assistant_message': {
      let messages = state.messages
      if (state.streamingId && state.streamingId !== event.id) {
        messages = messages.filter((message) => message.id !== state.streamingId)
      }
      messages = messages.filter((message) => message.id !== event.id)
      const message: ChatMessage = {
        id: event.id,
        role: 'assistant',
        blocks: event.blocks,
        at: event.at,
        streaming: false
      }

      const tools = { ...state.tools }
      for (const block of event.blocks) {
        if (block.type !== 'tool_use') continue
        const awaiting = toolStatusForPermission(state.permissions, block.id)
        tools[block.id] = {
          toolUseId: block.id,
          messageId: event.id,
          name: block.name,
          input: block.input,
          status: awaiting ?? 'running',
          startedAt: event.at
        }
      }

      return {
        ...state,
        messages: [...messages, message],
        tools,
        streamingId: null,
        status: event.blocks.some((block) => block.type === 'tool_use') ? 'working' : 'thinking'
      }
    }

    case 'tool_result': {
      const tool = state.tools[event.toolUseId]
      if (!tool) return state
      const status: ToolState['status'] = event.isError ? 'error' : 'done'
      return {
        ...state,
        tools: {
          ...state.tools,
          [event.toolUseId]: {
            ...tool,
            status,
            result: event.content,
            isError: event.isError,
            finishedAt: Date.now()
          }
        }
      }
    }

    case 'permission_request': {
      const permissions = {
        ...state.permissions,
        [event.request.requestId]: event.request
      }
      const tools = { ...state.tools }
      if (event.request.toolUseId && tools[event.request.toolUseId]) {
        tools[event.request.toolUseId] = {
          ...tools[event.request.toolUseId],
          status: 'awaiting-approval'
        }
      }
      return { ...state, permissions, tools }
    }

    case 'permission_done': {
      const permission = state.permissions[event.requestId]
      if (!permission) return state
      const status: PermissionRequest['status'] =
        event.decision === 'allow' || event.decision === 'allow-always'
          ? 'allowed'
          : event.decision === 'deny'
            ? 'denied'
            : 'expired'
      const permissions: Record<string, PermissionRequest> = {
        ...state.permissions,
        [event.requestId]: { ...permission, status }
      }
      const tools = { ...state.tools }
      if (permission.toolUseId && tools[permission.toolUseId]) {
        const tool = tools[permission.toolUseId]
        if (status === 'allowed') {
          tools[permission.toolUseId] = { ...tool, status: 'running' }
        } else if (status === 'denied') {
          tools[permission.toolUseId] = { ...tool, status: 'denied' }
        }
      }
      return { ...state, permissions, tools }
    }

    case 'result': {
      const next = clearStreaming(state)
      return {
        ...next,
        busy: false,
        status: 'idle',
        result: {
          isError: event.isError,
          durationMs: event.durationMs,
          costUsd: event.costUsd,
          numTurns: event.numTurns,
          error: event.error,
          at: Date.now()
        }
      }
    }

    case 'status':
      return {
        ...state,
        status: event.status,
        busy: event.status !== 'idle'
      }

    case 'notice':
      return {
        ...state,
        notices: [
          ...state.notices.slice(-4),
          { id: newId(), level: event.level, message: event.message, at: Date.now() }
        ]
      }

    case 'closed': {
      const next = clearStreaming(state)
      return { ...next, busy: false, status: 'idle' }
    }

    default:
      return state
  }
}

export function resolvePermissionLocally(
  state: ConversationUiState,
  requestId: string,
  status: 'allowed' | 'denied'
): ConversationUiState {
  const permission = state.permissions[requestId]
  if (!permission) return state
  return {
    ...state,
    permissions: {
      ...state.permissions,
      [requestId]: { ...permission, status }
    }
  }
}

export function removeNotice(state: ConversationUiState, noticeId: string): ConversationUiState {
  if (!state.notices.some((notice) => notice.id === noticeId)) return state
  return { ...state, notices: state.notices.filter((notice) => notice.id !== noticeId) }
}

export function pendingPermissions(state: ConversationUiState): PermissionRequest[] {
  return Object.values(state.permissions)
    .filter((permission) => permission.status === 'pending')
    .sort((a, b) => a.createdAt - b.createdAt)
}
