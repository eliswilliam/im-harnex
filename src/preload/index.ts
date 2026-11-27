import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type {
  ApiKeyOptions,
  AppConfig,
  AppState,
  AtelierApi,
  AttachmentCopy,
  AuthState,
  ConversationSnapshot,
  ConversationSummary,
  EngineEnvelope,
  PermissionMode,
  PermissionReply,
  Project,
  ThemePreference
} from '@shared/types'

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T): void => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: AtelierApi = {
  getState: () => ipcRenderer.invoke('state:get') as Promise<AppState>,
  refreshAuth: () => ipcRenderer.invoke('auth:refresh') as Promise<AuthState>,

  pickProject: () => ipcRenderer.invoke('project:pick') as Promise<Project | null>,
  addProject: (folderPath: string) => ipcRenderer.invoke('project:add', folderPath) as Promise<Project>,
  removeProject: (folderPath: string) => ipcRenderer.invoke('project:remove', folderPath) as Promise<void>,
  openFolder: (folderPath: string) => ipcRenderer.invoke('project:open', folderPath) as Promise<void>,

  listConversations: (projectPath: string) =>
    ipcRenderer.invoke('conv:list', projectPath) as Promise<ConversationSummary[]>,
  loadConversation: (projectPath: string, sessionId: string) =>
    ipcRenderer.invoke('conv:load', projectPath, sessionId) as Promise<ConversationSnapshot>,
  newConversation: (projectPath: string) =>
    ipcRenderer.invoke('conv:new', projectPath) as Promise<string>,
  deleteConversation: (projectPath: string, sessionId: string) =>
    ipcRenderer.invoke('conv:delete', projectPath, sessionId) as Promise<void>,
  renameConversation: (projectPath: string, sessionId: string, title: string) =>
    ipcRenderer.invoke('conv:rename', projectPath, sessionId, title) as Promise<void>,

  getPathForFile: (file: File) => webUtils.getPathForFile(file),

  send: (
    conversationId: string,
    projectPath: string,
    text: string,
    attachments?: AttachmentCopy[]
  ) =>
    ipcRenderer.invoke('chat:send', conversationId, projectPath, text, attachments) as Promise<void>,
  interrupt: (conversationId: string) =>
    ipcRenderer.invoke('chat:interrupt', conversationId) as Promise<void>,
  stop: (conversationId: string) => ipcRenderer.invoke('chat:stop', conversationId) as Promise<void>,
  answerPermission: (reply: PermissionReply) =>
    ipcRenderer.invoke('chat:permission', reply) as Promise<void>,
  setPermissionMode: (mode: PermissionMode) =>
    ipcRenderer.invoke('settings:permission-mode', mode) as Promise<void>,
  setModel: (model: string | null) => ipcRenderer.invoke('settings:model', model) as Promise<void>,
  setTheme: (theme: ThemePreference) =>
    ipcRenderer.invoke('settings:theme', theme) as Promise<void>,
  setOnboarded: (value: boolean) =>
    ipcRenderer.invoke('settings:onboarded', value) as Promise<void>,

  logout: () => ipcRenderer.invoke('auth:logout') as Promise<AuthState>,
  setApiKey: (key: string | null, options?: ApiKeyOptions) =>
    ipcRenderer.invoke('auth:set-key', key, options) as Promise<AuthState>,
  setApiProvider: (options: ApiKeyOptions) =>
    ipcRenderer.invoke('auth:set-provider', options) as Promise<AuthState>,

  openLogs: () => ipcRenderer.invoke('logs:open') as Promise<void>,
  getLogTail: () => ipcRenderer.invoke('logs:tail') as Promise<string>,
  openExternal: (url: string) => ipcRenderer.invoke('shell:open-external', url) as Promise<void>,
  showWindow: () => ipcRenderer.invoke('window:show') as Promise<void>,
  minimizeWindow: () => ipcRenderer.invoke('window:minimize') as Promise<void>,
  toggleMaximizeWindow: () =>
    ipcRenderer.invoke('window:toggle-maximize') as Promise<boolean>,
  closeWindow: () => ipcRenderer.invoke('window:close') as Promise<void>,

  onEngineEvent: (cb: (payload: EngineEnvelope) => void) => subscribe('engine:event', cb),
  onAuthChanged: (cb: (auth: AuthState) => void) => subscribe('auth:changed', cb),
  onConfigChanged: (cb: (config: AppConfig) => void) => subscribe('config:changed', cb),
  onNavigate: (cb: (target: { conversationId: string; projectPath: string }) => void) =>
    subscribe('app:navigate', cb),
  onWindowState: (cb: (maximized: boolean) => void) => subscribe('window:state', cb)
}

contextBridge.exposeInMainWorld('atelier', api)
