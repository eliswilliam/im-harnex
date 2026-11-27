/** Types partagés entre le processus principal, le preload et l'interface. */

export type PermissionMode = 'default' | 'acceptEdits' | 'plan' | 'bypassPermissions' | 'auto'
export type ThemePreference = 'system' | 'light' | 'dark'

export interface Project {
  path: string
  name: string
  addedAt: number
  lastOpenedAt: number
}

export interface WindowBounds {
  x?: number
  y?: number
  width: number
  height: number
  maximized?: boolean
}

export interface AppConfig {
  projects: Project[]
  lastProjectPath: string | null
  lastConversationByProject: Record<string, string>
  model: string | null
  permissionMode: PermissionMode
  /** Vrai une fois le mode d'autorisation initialisé (choix explicite ou défaut appliqué). */
  permissionModeChosen: boolean
  theme: ThemePreference
  onboarded: boolean
  hasApiKey: boolean
  /** URL d'un fournisseur compatible Anthropic. `null` = API Anthropic. */
  apiBaseUrl: string | null
  /** Modèle à utiliser chez ce fournisseur (obligatoire s'il n'est pas Anthropic). */
  apiModel: string | null
  /** Vrai dès que le fournisseur a été choisi (automatiquement ou manuellement). */
  providerConfigured: boolean
  windowBounds?: WindowBounds
}

export type AttachmentKind = 'image' | 'video' | 'audio' | 'document' | 'other'

/** Fichier joint à un message. */
export interface AttachmentInfo {
  /** Chemin absolu du fichier d'origine. */
  path: string
  name: string
  size: number
  kind: AttachmentKind
}

/** Copie d'une pièce jointe vers le dossier de travail. */
export interface AttachmentCopy {
  source: string
  /** Chemin relatif au dossier de travail, sous `.im-harnex/attachments`. */
  dest: string
}

/** Paramètres d'un fournisseur compatible Anthropic (DeepSeek, OpenRouter…). */
export interface ApiKeyOptions {
  baseUrl?: string | null
  model?: string | null
}

export interface AuthState {
  loggedIn: boolean
  method: 'oauth' | 'apiKey' | 'none'
  detail: string | null
  error: string | null
  checkedAt: number
}

export interface AppState {
  config: AppConfig
  auth: AuthState
  version: string
  engineOk: boolean
  engineError: string | null
  platform: string
  logsPath: string
}

/* ------------------------------------------------------------------ */
/* Conversation                                                        */
/* ------------------------------------------------------------------ */

export interface TextBlock {
  type: 'text'
  text: string
}

export interface ThinkingBlock {
  type: 'thinking'
  text: string
}

export interface ToolUseBlock {
  type: 'tool_use'
  id: string
  name: string
  input: Record<string, unknown>
}

export type ContentBlock = TextBlock | ThinkingBlock | ToolUseBlock

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  blocks: ContentBlock[]
  at: number
  streaming?: boolean
  /** Message ajouté par Claude Code lui-même (outil, rappel…) et non par la personne. */
  synthetic?: boolean
}

export type ToolStatus = 'preparing' | 'awaiting-approval' | 'running' | 'done' | 'error' | 'denied'

export interface ToolState {
  toolUseId: string
  messageId: string
  name: string
  input: Record<string, unknown>
  status: ToolStatus
  result?: string
  isError?: boolean
  startedAt: number
  finishedAt?: number
}

export interface DiffLine {
  type: 'add' | 'del' | 'ctx' | 'meta'
  text: string
}

export interface DiffHunk {
  header: string
  lines: DiffLine[]
}

export interface FileDiff {
  path: string
  isNew: boolean
  added: number
  removed: number
  hunks: DiffHunk[]
}

export type PermissionDecision = 'allow' | 'allow-always' | 'deny'

export interface PermissionRequest {
  requestId: string
  conversationId: string
  toolUseId: string | null
  toolName: string
  input: Record<string, unknown>
  title: string
  detail: string | null
  diffs: FileDiff[]
  allowAlways: boolean
  createdAt: number
  status: 'pending' | 'allowed' | 'denied' | 'expired'
}

export interface PermissionReply {
  requestId: string
  decision: PermissionDecision
  message?: string
}

export interface ConversationSummary {
  /** Identifiant de session Claude Code (UUID). */
  id: string
  title: string
  preview: string | null
  createdAt: number
  updatedAt: number
  gitBranch?: string
}

export interface ConversationSnapshot {
  id: string
  sessionId: string | null
  projectPath: string
  messages: ChatMessage[]
  tools: ToolState[]
  permissions: PermissionRequest[]
}

/* ------------------------------------------------------------------ */
/* Événements moteur (main -> renderer)                                */
/* ------------------------------------------------------------------ */

export type EngineEvent =
  | {
      kind: 'init'
      sessionId: string
      model: string
      cwd: string
      permissionMode: string
      tools: string[]
    }
  | { kind: 'user_message'; id: string; text: string; at: number }
  | {
      kind: 'assistant_message'
      id: string
      blocks: ContentBlock[]
      parentToolUseId: string | null
      at: number
    }
  | {
      kind: 'stream_start'
      id: string
      at: number
    }
  | {
      kind: 'stream_block'
      messageId: string
      index: number
      block:
        | { type: 'text'; text: string }
        | { type: 'thinking'; text: string }
        | { type: 'tool_use'; id: string; name: string }
    }
  | {
      kind: 'stream_delta'
      messageId: string
      index: number
      deltaType: 'text' | 'thinking' | 'input_json'
      text: string
    }
  | { kind: 'stream_stop'; messageId: string }
  | {
      kind: 'tool_result'
      toolUseId: string
      content: string
      isError: boolean
    }
  | { kind: 'permission_request'; request: PermissionRequest }
  | { kind: 'permission_done'; requestId: string; decision: PermissionDecision | 'expired' }
  | {
      kind: 'result'
      isError: boolean
      subtype: string
      durationMs: number
      costUsd: number | null
      numTurns: number | null
      error: string | null
    }
  | { kind: 'status'; status: 'idle' | 'thinking' | 'working' }
  | { kind: 'notice'; level: 'info' | 'warning' | 'error'; message: string }
  | { kind: 'closed'; reason: string | null }

export interface EngineEnvelope {
  conversationId: string
  event: EngineEvent
}

/* ------------------------------------------------------------------ */
/* API exposée au renderer                                             */
/* ------------------------------------------------------------------ */

export interface AtelierApi {
  getState(): Promise<AppState>
  refreshAuth(): Promise<AuthState>

  pickProject(): Promise<Project | null>
  addProject(folderPath: string): Promise<Project>
  removeProject(folderPath: string): Promise<void>
  openFolder(folderPath: string): Promise<void>

  listConversations(projectPath: string): Promise<ConversationSummary[]>
  loadConversation(projectPath: string, sessionId: string): Promise<ConversationSnapshot>
  newConversation(projectPath: string): Promise<string>
  deleteConversation(projectPath: string, sessionId: string): Promise<void>
  renameConversation(projectPath: string, sessionId: string, title: string): Promise<void>

  getPathForFile(file: File): string

  send(
    conversationId: string,
    projectPath: string,
    text: string,
    attachments?: AttachmentCopy[]
  ): Promise<void>
  interrupt(conversationId: string): Promise<void>
  stop(conversationId: string): Promise<void>
  answerPermission(reply: PermissionReply): Promise<void>
  setPermissionMode(mode: PermissionMode): Promise<void>
  setModel(model: string | null): Promise<void>
  setTheme(theme: ThemePreference): Promise<void>
  setOnboarded(value: boolean): Promise<void>

  logout(): Promise<AuthState>
  setApiKey(key: string | null, options?: ApiKeyOptions): Promise<AuthState>
  setApiProvider(options: ApiKeyOptions): Promise<AuthState>

  openLogs(): Promise<void>
  getLogTail(): Promise<string>
  openExternal(url: string): Promise<void>
  showWindow(): Promise<void>
  minimizeWindow(): Promise<void>
  toggleMaximizeWindow(): Promise<boolean>
  closeWindow(): Promise<void>

  onEngineEvent(cb: (payload: EngineEnvelope) => void): () => void
  onAuthChanged(cb: (auth: AuthState) => void): () => void
  onConfigChanged(cb: (config: AppConfig) => void): () => void
  onNavigate(cb: (target: { conversationId: string; projectPath: string }) => void): () => void
  onWindowState(cb: (maximized: boolean) => void): () => void
}
