import { randomUUID } from 'node:crypto'
import { app } from 'electron'
import type {
  CanUseTool,
  Options,
  PermissionResult,
  PermissionUpdate,
  Query,
  SDKMessage,
  SDKUserMessage
} from '@anthropic-ai/claude-agent-sdk'
import { cleanBaseUrl } from '@shared/defaults'
import type {
  ContentBlock,
  EngineEnvelope,
  EngineEvent,
  PermissionDecision,
  PermissionMode,
  PermissionRequest,
  PermissionReply,
  ToolState
} from '@shared/types'
import { getAuthState } from './auth'
import { getClaudeExecutable } from './claude-path'
import { configStore } from './config'
import { buildDiffs, describeTool } from './diffs'
import { log } from './logger'
import { loadSdk } from './sdk'

type Emit = (event: EngineEvent) => void

interface PendingPermission {
  requestId: string
  input: Record<string, unknown>
  toolUseID: string
  suggestions: PermissionUpdate[] | undefined
  autoKey: string
  settled: boolean
  resolve: (result: PermissionResult) => void
}

function autoKey(toolName: string, input: Record<string, unknown>): string {
  if (toolName === 'Bash') {
    return `Bash:${typeof input.command === 'string' ? input.command : JSON.stringify(input)}`
  }
  return toolName
}

function flattenContent(content: unknown): string {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((block) => {
        if (!block || typeof block !== 'object') return ''
        const record = block as Record<string, unknown>
        if (typeof record.text === 'string') return record.text
        if (record.type === 'image') return '[image]'
        return ''
      })
      .filter(Boolean)
      .join('\n')
  }
  if (content === undefined || content === null) return ''
  try {
    return JSON.stringify(content, null, 2)
  } catch {
    return String(content)
  }
}

function buildEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  const apiKey = configStore.getApiKey()
  if (apiKey) {
    const { apiBaseUrl, apiModel } = configStore.get()
    const baseUrl = cleanBaseUrl(apiBaseUrl)
    // Une clé configurée dans l'application prend le pas sur l'environnement
    // hérité, pour éviter de mélanger une clé et un point d'accès étrangers.
    delete env.ANTHROPIC_API_KEY
    delete env.ANTHROPIC_AUTH_TOKEN
    delete env.ANTHROPIC_BASE_URL
    delete env.ANTHROPIC_MODEL
    delete env.ANTHROPIC_SMALL_FAST_MODEL
    if (baseUrl) {
      // Fournisseur compatible Anthropic (DeepSeek, OpenRouter…) : le jeton
      // part en en-tête Authorization, et le modèle doit être celui du service.
      env.ANTHROPIC_BASE_URL = baseUrl
      env.ANTHROPIC_AUTH_TOKEN = apiKey
      if (apiModel) {
        env.ANTHROPIC_MODEL = apiModel
        env.ANTHROPIC_SMALL_FAST_MODEL = apiModel
      }
    } else {
      env.ANTHROPIC_API_KEY = apiKey
    }
  }
  env.CLAUDE_AGENT_SDK_CLIENT_APP = `im-harnex/${app.getVersion()}`
  return env
}

export interface SessionOptions {
  conversationId: string
  projectPath: string
  fresh: boolean
  permissionMode: PermissionMode
  model: string | null
}

export class ChatSession {
  readonly conversationId: string
  readonly projectPath: string
  private fresh: boolean

  private query: Query | null = null
  private abort: AbortController | null = null
  private startedPromise: Promise<void> | null = null
  private inputQueue: SDKUserMessage[] = []
  private inputWaiters: Array<(value: SDKUserMessage | null) => void> = []
  private closed = false
  private pending = new Map<string, PendingPermission>()
  private autoAllowed = new Set<string>()
  private currentPermissionMode: PermissionMode
  private model: string | null
  private disposed = false

  constructor(
    options: SessionOptions,
    private emit: Emit
  ) {
    this.conversationId = options.conversationId
    this.projectPath = options.projectPath
    this.fresh = options.fresh
    this.currentPermissionMode = options.permissionMode
    this.model = options.model
  }

  get isRunning(): boolean {
    return Boolean(this.query)
  }

  async send(text: string): Promise<void> {
    if (this.disposed) throw new Error('Conversation fermée')
    await this.ensureStarted()
    this.emit({ kind: 'status', status: 'thinking' })
    this.pushInput(text)
  }

  private async ensureStarted(): Promise<void> {
    if (this.startedPromise) return this.startedPromise
    this.startedPromise = this.start()
    return this.startedPromise
  }

  private async start(): Promise<void> {
    const { query } = await loadSdk()
    this.abort = new AbortController()
    this.closed = false
    this.disposed = false

    const permissionMode = this.currentPermissionMode as Options['permissionMode']
    const options: Options = {
      cwd: this.projectPath,
      pathToClaudeCodeExecutable: getClaudeExecutable(),
      includePartialMessages: true,
      permissionMode,
      // Le mode « Tout autoriser » est un choix explicite de l'interface ; le
      // SDK exige cette option pour l'accepter (y compris en cours de session).
      allowDangerouslySkipPermissions: true,
      canUseTool: this.handlePermission as CanUseTool,
      model: configStore.get().apiBaseUrl ? undefined : this.model ?? undefined,
      sessionId: this.fresh ? this.conversationId : undefined,
      resume: this.fresh ? undefined : this.conversationId,
      settingSources: ['user', 'project', 'local'],
      abortController: this.abort,
      env: buildEnv(),
      stderr: (data) => log('[claude]', data.trimEnd())
    }

    log('Démarrage de la session', this.conversationId, 'dans', this.projectPath)
    this.query = query({ prompt: this.inputStream(), options })
    void this.consume(this.query)
  }

  private async *inputStream(): AsyncGenerator<SDKUserMessage> {
    while (!this.closed) {
      const next = await this.nextInput()
      if (!next) return
      yield next
    }
  }

  private nextInput(): Promise<SDKUserMessage | null> {
    const queued = this.inputQueue.shift()
    if (queued) return Promise.resolve(queued)
    return new Promise((resolve) => this.inputWaiters.push(resolve))
  }

  private pushInput(text: string): void {
    const message = {
      type: 'user',
      message: { role: 'user', content: [{ type: 'text', text }] },
      parent_tool_use_id: null,
      session_id: this.conversationId
    } as unknown as SDKUserMessage

    const waiter = this.inputWaiters.shift()
    if (waiter) waiter(message)
    else this.inputQueue.push(message)
  }

  private async consume(query: Query): Promise<void> {
    let reason: string | null = null
    try {
      for await (const message of query) {
        this.handleMessage(message)
      }
    } catch (err) {
      if (!this.closed) {
        reason = 'Le moteur Claude Code s’est arrêté de façon inattendue.'
        log('Erreur du moteur', err)
        this.emit({ kind: 'notice', level: 'error', message: reason })
      }
    } finally {
      this.denyAllPending('Conversation interrompue.')
      this.query = null
      this.startedPromise = null
      this.fresh = false
      this.emit({ kind: 'closed', reason })
    }
  }

  private handleMessage(message: SDKMessage): void {
    switch (message.type) {
      case 'system': {
        const sub = (message as { subtype?: string }).subtype
        if (sub === 'init') {
          const init = message as unknown as {
            session_id: string
            model: string
            cwd: string
            permissionMode?: string
            tools?: string[]
          }
          this.emit({
            kind: 'init',
            sessionId: init.session_id,
            model: init.model,
            cwd: init.cwd,
            permissionMode: init.permissionMode ?? this.currentPermissionMode,
            tools: init.tools ?? []
          })
          return
        }
        if (sub === 'compact_boundary') {
          this.emit({ kind: 'notice', level: 'info', message: 'Conversation compactée.' })
          return
        }
        if (sub === 'api_retry') {
          this.emit({
            kind: 'notice',
            level: 'warning',
            message: 'Connexion instable — nouvelle tentative en cours.'
          })
          return
        }
        if (sub === 'informational') {
          const info = message as unknown as { message?: string; text?: string }
          const text = info.message ?? info.text
          if (typeof text === 'string' && text.trim()) {
            this.emit({ kind: 'notice', level: 'info', message: text.trim() })
          }
          return
        }
        return
      }

      case 'assistant': {
        if (message.parent_tool_use_id) return
        const content: unknown = message.message?.content
        const blocks: ContentBlock[] = []
        if (Array.isArray(content)) {
          for (const raw of content) {
            if (!raw || typeof raw !== 'object') continue
            const block = raw as Record<string, unknown>
            if (block.type === 'text' && typeof block.text === 'string') {
              if (block.text.trim()) blocks.push({ type: 'text', text: block.text })
            } else if (block.type === 'thinking' && typeof block.thinking === 'string') {
              if (block.thinking.trim()) blocks.push({ type: 'thinking', text: block.thinking })
            } else if (block.type === 'tool_use' && typeof block.name === 'string') {
              blocks.push({
                type: 'tool_use',
                id: String(block.id),
                name: block.name,
                input: (block.input as Record<string, unknown>) ?? {}
              })
            }
          }
        } else if (typeof content === 'string' && content.trim()) {
          blocks.push({ type: 'text', text: content })
        }

        if (blocks.length === 0) return
        if (blocks.some((b) => b.type === 'tool_use')) {
          this.emit({ kind: 'status', status: 'working' })
        }
        this.emit({
          kind: 'assistant_message',
          id: message.uuid,
          blocks,
          parentToolUseId: message.parent_tool_use_id ?? null,
          at: Date.now()
        })
        return
      }

      case 'user': {
        const content: unknown = message.message?.content
        if (!Array.isArray(content)) return
        for (const raw of content) {
          if (!raw || typeof raw !== 'object') continue
          const block = raw as Record<string, unknown>
          if (block.type === 'tool_result') {
            this.emit({
              kind: 'tool_result',
              toolUseId: String(block.tool_use_id ?? ''),
              content: flattenContent(block.content),
              isError: block.is_error === true
            })
          }
        }
        return
      }

      case 'stream_event': {
        this.handleStreamEvent(message)
        return
      }

      case 'result': {
        const raw = message as unknown as {
          is_error?: boolean
          subtype?: string
          duration_ms?: number
          total_cost_usd?: number
          num_turns?: number
          result?: unknown
          errors?: unknown
        }
        let errorText: string | null = null
        if (raw.is_error) {
          if (typeof raw.result === 'string' && raw.result.trim()) errorText = raw.result.trim()
          else if (Array.isArray(raw.errors)) errorText = raw.errors.map(String).join('\n')
          else errorText = 'La requête a échoué.'
        }
        this.emit({
          kind: 'result',
          isError: raw.is_error === true,
          subtype: raw.subtype ?? 'success',
          durationMs: raw.duration_ms ?? 0,
          costUsd: typeof raw.total_cost_usd === 'number' ? raw.total_cost_usd : null,
          numTurns: typeof raw.num_turns === 'number' ? raw.num_turns : null,
          error: errorText
        })
        this.emit({ kind: 'status', status: 'idle' })
        return
      }

      case 'tool_progress': {
        this.emit({ kind: 'status', status: 'working' })
        return
      }

      case 'auth_status': {
        const raw = message as unknown as { error?: string; isAuthenticating?: boolean }
        if (raw.error) {
          this.emit({ kind: 'notice', level: 'error', message: raw.error })
        }
        return
      }

      default:
        return
    }
  }

  private handleStreamEvent(message: SDKMessage): void {
    const raw = message as unknown as {
      uuid: string
      event?: {
        type?: string
        index?: number
        content_block?: { type?: string; id?: string; name?: string; text?: string; thinking?: string }
        delta?: { type?: string; text?: string; thinking?: string; partial_json?: string }
      }
    }
    const event = raw.event
    if (!event || !event.type) return
    const messageId = raw.uuid

    switch (event.type) {
      case 'message_start':
        this.emit({ kind: 'stream_start', id: messageId, at: Date.now() })
        return
      case 'content_block_start': {
        const block = event.content_block
        const index = event.index ?? 0
        if (!block) return
        if (block.type === 'text' || block.type === 'thinking') {
          this.emit({
            kind: 'stream_block',
            messageId,
            index,
            block: { type: block.type, text: block.text ?? block.thinking ?? '' }
          })
        } else if (block.type === 'tool_use') {
          this.emit({
            kind: 'stream_block',
            messageId,
            index,
            block: { type: 'tool_use', id: String(block.id ?? ''), name: String(block.name ?? '') }
          })
        }
        return
      }
      case 'content_block_delta': {
        const delta = event.delta
        const index = event.index ?? 0
        if (!delta) return
        if (delta.type === 'text_delta' && typeof delta.text === 'string') {
          this.emit({ kind: 'stream_delta', messageId, index, deltaType: 'text', text: delta.text })
        } else if (delta.type === 'thinking_delta' && typeof delta.thinking === 'string') {
          this.emit({
            kind: 'stream_delta',
            messageId,
            index,
            deltaType: 'thinking',
            text: delta.thinking
          })
        } else if (delta.type === 'input_json_delta' && typeof delta.partial_json === 'string') {
          this.emit({
            kind: 'stream_delta',
            messageId,
            index,
            deltaType: 'input_json',
            text: delta.partial_json
          })
        }
        return
      }
      case 'message_stop':
        this.emit({ kind: 'stream_stop', messageId })
        return
      default:
        return
    }
  }

  private handlePermission: CanUseTool = (toolName, input, options) => {
    const key = autoKey(toolName, input)
    if (this.autoAllowed.has(key)) {
      return Promise.resolve({
        behavior: 'allow',
        updatedInput: input,
        toolUseID: options.toolUseID
      })
    }

    const requestId = randomUUID()
    const described = describeTool(toolName, input, this.projectPath)
    const request: PermissionRequest = {
      requestId,
      conversationId: this.conversationId,
      toolUseId: options.toolUseID ?? null,
      toolName,
      input,
      title: described.title,
      detail: described.detail,
      diffs: buildDiffs(toolName, input, this.projectPath),
      allowAlways: options.suppressAlwaysAllowRule !== true,
      createdAt: Date.now(),
      status: 'pending'
    }

    return new Promise<PermissionResult>((resolve) => {
      const entry: PendingPermission = {
        requestId,
        input,
        toolUseID: options.toolUseID,
        suggestions: options.suggestions,
        autoKey: key,
        settled: false,
        resolve
      }
      this.pending.set(requestId, entry)

      if (options.signal) {
        options.signal.addEventListener(
          'abort',
          () => {
            if (entry.settled) return
            entry.settled = true
            this.pending.delete(requestId)
            this.emit({ kind: 'permission_done', requestId, decision: 'expired' })
            resolve({ behavior: 'deny', message: 'Demande annulée.', toolUseID: options.toolUseID })
          },
          { once: true }
        )
      }

      this.emit({ kind: 'permission_request', request })
    })
  }

  answerPermission(reply: PermissionReply): void {
    const entry = this.pending.get(reply.requestId)
    if (!entry || entry.settled) return
    entry.settled = true
    this.pending.delete(reply.requestId)

    if (reply.decision === 'deny') {
      this.emit({ kind: 'permission_done', requestId: reply.requestId, decision: 'deny' })
      entry.resolve({
        behavior: 'deny',
        message: reply.message?.trim() || 'Action refusée par la personne.',
        toolUseID: entry.toolUseID
      })
      return
    }

    const decision: PermissionDecision = reply.decision
    if (decision === 'allow-always') {
      this.autoAllowed.add(entry.autoKey)
      const suggestions = entry.suggestions?.map(
        (suggestion) => ({ ...suggestion, destination: 'session' }) as PermissionUpdate
      )
      this.emit({ kind: 'permission_done', requestId: reply.requestId, decision })
      entry.resolve({
        behavior: 'allow',
        updatedInput: entry.input,
        updatedPermissions: suggestions && suggestions.length > 0 ? suggestions : undefined,
        toolUseID: entry.toolUseID
      })
      return
    }

    this.emit({ kind: 'permission_done', requestId: reply.requestId, decision })
    entry.resolve({
      behavior: 'allow',
      updatedInput: entry.input,
      toolUseID: entry.toolUseID
    })
  }

  private denyAllPending(message: string): void {
    for (const entry of this.pending.values()) {
      if (entry.settled) continue
      entry.settled = true
      try {
        entry.resolve({ behavior: 'deny', message, toolUseID: entry.toolUseID })
      } catch {
        /* ignore */
      }
      this.emit({ kind: 'permission_done', requestId: entry.requestId, decision: 'expired' })
    }
    this.pending.clear()
  }

  async interrupt(): Promise<void> {
    this.denyAllPending('Interrompu par la personne.')
    try {
      await this.query?.interrupt()
    } catch (err) {
      log('Interruption impossible', err)
    }
    this.emit({ kind: 'status', status: 'idle' })
  }

  async setPermissionMode(mode: PermissionMode): Promise<void> {
    this.currentPermissionMode = mode
    try {
      await this.query?.setPermissionMode(mode)
    } catch (err) {
      log('Changement de mode impossible', err)
    }
  }

  async setModel(model: string | null): Promise<void> {
    this.model = model
    // Avec un fournisseur tiers, le modèle est imposé par sa configuration.
    if (configStore.get().apiBaseUrl) return
    try {
      await this.query?.setModel(model ?? undefined)
    } catch (err) {
      log('Changement de modèle impossible', err)
    }
  }

  close(): void {
    this.closed = true
    this.disposed = true
    this.denyAllPending('Conversation fermée.')
    for (const waiter of this.inputWaiters.splice(0)) waiter(null)
    try {
      this.abort?.abort()
    } catch {
      /* ignore */
    }
    this.query = null
    this.startedPromise = null
  }
}

/* ------------------------------------------------------------------ */
/* Gestionnaire de sessions                                            */
/* ------------------------------------------------------------------ */

export class SessionManager {
  private sessions = new Map<string, ChatSession>()
  private projectByConversation = new Map<string, string>()

  constructor(private publish: (payload: EngineEnvelope) => void) {}

  createConversation(projectPath: string): string {
    const id = randomUUID()
    const session = new ChatSession(
      {
        conversationId: id,
        projectPath,
        fresh: true,
        permissionMode: configStore.get().permissionMode,
        model: configStore.get().model
      },
      (event) => this.publish({ conversationId: id, event })
    )
    this.sessions.set(id, session)
    this.projectByConversation.set(id, projectPath)
    return id
  }

  private ensureConversation(conversationId: string, projectPath: string): ChatSession {
    let session = this.sessions.get(conversationId)
    if (session) return session
    session = new ChatSession(
      {
        conversationId,
        projectPath,
        fresh: false,
        permissionMode: configStore.get().permissionMode,
        model: configStore.get().model
      },
      (event) => this.publish({ conversationId, event })
    )
    this.sessions.set(conversationId, session)
    this.projectByConversation.set(conversationId, projectPath)
    return session
  }

  get(conversationId: string): ChatSession | undefined {
    return this.sessions.get(conversationId)
  }

  async send(conversationId: string, projectPath: string, text: string): Promise<void> {
    const session = this.ensureConversation(conversationId, projectPath)
    await session.send(text)
    this.trimIdleSessions(conversationId)
  }

  async answerPermission(reply: PermissionReply): Promise<void> {
    for (const session of this.sessions.values()) {
      session.answerPermission(reply)
    }
  }

  async interrupt(conversationId: string): Promise<void> {
    await this.sessions.get(conversationId)?.interrupt()
  }

  close(conversationId: string): void {
    const session = this.sessions.get(conversationId)
    if (!session) return
    session.close()
    this.sessions.delete(conversationId)
    this.projectByConversation.delete(conversationId)
  }

  closeProject(projectPath: string): void {
    for (const [id, folder] of [...this.projectByConversation.entries()]) {
      if (folder === projectPath) this.close(id)
    }
  }

  async setPermissionMode(mode: PermissionMode): Promise<void> {
    await Promise.all([...this.sessions.values()].map((s) => s.setPermissionMode(mode)))
  }

  async setModel(model: string | null): Promise<void> {
    await Promise.all([...this.sessions.values()].map((s) => s.setModel(model)))
  }

  private trimIdleSessions(keepId: string): void {
    const idles = [...this.sessions.entries()].filter(
      ([id, session]) => id !== keepId && !session.isRunning
    )
    for (const [id] of idles.slice(0, 8)) {
      this.close(id)
    }
  }

  closeAll(): void {
    for (const id of [...this.sessions.keys()]) this.close(id)
  }
}

export function makeToolState(
  block: { id: string; name: string; input: Record<string, unknown> },
  messageId: string
): ToolState {
  return {
    toolUseId: block.id,
    messageId,
    name: block.name,
    input: block.input,
    status: 'done',
    startedAt: Date.now()
  }
}

export function currentAuthIsUsable(): boolean {
  return getAuthState().loggedIn
}
