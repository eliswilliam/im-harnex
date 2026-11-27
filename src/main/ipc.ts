import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type {
  ApiKeyOptions,
  AppState,
  AttachmentCopy,
  PermissionMode,
  PermissionReply,
  ThemePreference
} from '@shared/types'
import { cleanBaseUrl } from '@shared/defaults'
import { ATTACHMENT_ROOT } from '@shared/attachments'
import { checkAuth, logout } from './auth'
import { checkEngine, getClaudeExecutable } from './claude-path'
import { configStore } from './config'
import { SessionManager } from './engine'
import { getLogPath, log, readLogTail } from './logger'
import {
  deleteConversation,
  listConversations,
  loadConversation,
  renameConversation
} from './sessions'

export function broadcast(channel: string, payload: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(channel, payload)
  }
}

interface IpcDependencies {
  manager: SessionManager
  applyTheme: (theme: ThemePreference) => void
}

function assertFolder(folderPath: string): void {
  const stat = fs.statSync(folderPath)
  if (!stat.isDirectory()) throw new Error('Ce chemin n’est pas un dossier.')
}

/* ------------------------------------------------------------------ */
/* Pièces jointes                                                      */
/* ------------------------------------------------------------------ */

/** Vérifie qu'une destination reste bien sous `.im-harnex/attachments`. */
function resolveAttachmentDest(projectPath: string, dest: string): string {
  const normalized = dest.replace(/\\/g, '/')
  if (!normalized.startsWith(`${ATTACHMENT_ROOT}/`) || normalized.includes('..')) {
    throw new Error('Chemin de pièce jointe invalide.')
  }
  const root = path.resolve(projectPath, ATTACHMENT_ROOT)
  const absolute = path.resolve(projectPath, normalized)
  if (!absolute.toLowerCase().startsWith(`${root.toLowerCase()}${path.sep}`)) {
    throw new Error('Chemin de pièce jointe invalide.')
  }
  return absolute
}

async function copyAttachments(projectPath: string, copies: AttachmentCopy[]): Promise<void> {
  for (const copy of copies) {
    if (!copy || typeof copy.source !== 'string' || typeof copy.dest !== 'string') continue
    const stat = await fs.promises.stat(copy.source)
    if (!stat.isFile()) throw new Error(`Fichier introuvable : ${path.basename(copy.source)}`)
    const destination = resolveAttachmentDest(projectPath, copy.dest)
    await fs.promises.mkdir(path.dirname(destination), { recursive: true })
    await fs.promises.copyFile(copy.source, destination)
  }
}

async function removeConversationAttachments(projectPath: string, sessionId: string): Promise<void> {
  if (!/^[a-zA-Z0-9-]+$/.test(sessionId)) return
  try {
    await fs.promises.rm(path.join(projectPath, ATTACHMENT_ROOT, sessionId), {
      recursive: true,
      force: true
    })
  } catch (err) {
    log('Impossible de supprimer les pièces jointes', sessionId, err)
  }
}

/** Valide l'adresse et le modèle d'un fournisseur compatible Anthropic. */
function normalizeProvider(options?: ApiKeyOptions): {
  apiBaseUrl: string | null
  apiModel: string | null
} {
  const baseUrl = cleanBaseUrl(options?.baseUrl)
  const model = options?.model?.trim() || null
  if (!baseUrl) return { apiBaseUrl: null, apiModel: null }

  let parsed: URL
  try {
    parsed = new URL(baseUrl)
  } catch {
    throw new Error('L’adresse de l’API est invalide.')
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('L’adresse de l’API doit commencer par https://.')
  }
  if (!model) {
    throw new Error(
      'Indiquez le modèle attendu par ce fournisseur (par exemple deepseek-flash).'
    )
  }
  return { apiBaseUrl: baseUrl, apiModel: model }
}

export function registerIpc({ manager, applyTheme }: IpcDependencies): void {
  ipcMain.handle('state:get', async (): Promise<AppState> => {
    const engine = checkEngine()
    return {
      config: configStore.get(),
      auth: await checkAuth(),
      version: app.getVersion(),
      engineOk: engine.ok,
      engineError: engine.error,
      platform: process.platform,
      logsPath: getLogPath()
    }
  })

  ipcMain.handle('auth:refresh', () => checkAuth())
  ipcMain.handle('auth:logout', () => logout())
  ipcMain.handle(
    'auth:set-key',
    async (_event, key: string | null, options?: ApiKeyOptions) => {
      const apiKey = key && key.trim() ? key.trim() : null
      if (apiKey) configStore.update({ ...normalizeProvider(options), providerConfigured: true })
      configStore.setApiKey(apiKey)
      return checkAuth()
    }
  )
  ipcMain.handle('auth:set-provider', async (_event, options?: ApiKeyOptions) => {
    configStore.update({ ...normalizeProvider(options), providerConfigured: true })
    return checkAuth()
  })

  ipcMain.handle('project:pick', async () => {
    const window = BrowserWindow.getFocusedWindow()
    const options: Electron.OpenDialogOptions = {
      title: 'Choisir un dossier de travail',
      buttonLabel: 'Choisir ce dossier',
      properties: ['openDirectory', 'createDirectory']
    }
    const result = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) return null
    return configStore.addProject(result.filePaths[0])
  })

  ipcMain.handle('project:add', async (_event, folderPath: string) => {
    assertFolder(folderPath)
    return configStore.addProject(folderPath)
  })

  ipcMain.handle('project:remove', async (_event, folderPath: string) => {
    manager.closeProject(folderPath)
    configStore.removeProject(folderPath)
  })

  ipcMain.handle('project:open', async (_event, folderPath: string) => {
    const error = await shell.openPath(folderPath)
    if (error) log('Ouverture du dossier impossible', folderPath, error)
  })

  ipcMain.handle('conv:list', async (_event, projectPath: string) => {
    return listConversations(projectPath)
  })

  ipcMain.handle('conv:load', async (_event, projectPath: string, sessionId: string) => {
    configStore.setLastConversation(projectPath, sessionId)
    return loadConversation(projectPath, sessionId)
  })

  ipcMain.handle('conv:new', async (_event, projectPath: string) => {
    const id = manager.createConversation(projectPath)
    configStore.setLastConversation(projectPath, id)
    return id
  })

  ipcMain.handle('conv:delete', async (_event, projectPath: string, sessionId: string) => {
    manager.close(sessionId)
    await deleteConversation(projectPath, sessionId)
    await removeConversationAttachments(projectPath, sessionId)
  })

  ipcMain.handle(
    'conv:rename',
    async (_event, projectPath: string, sessionId: string, title: string) => {
      await renameConversation(projectPath, sessionId, title)
    }
  )

  ipcMain.handle(
    'chat:send',
    async (
      _event,
      conversationId: string,
      projectPath: string,
      text: string,
      attachments?: AttachmentCopy[]
    ) => {
      if (!text.trim() && !(attachments && attachments.length > 0)) return
      if (attachments && attachments.length > 0) {
        assertFolder(projectPath)
        await copyAttachments(projectPath, attachments)
      }
      await manager.send(conversationId, projectPath, text)
    }
  )


  ipcMain.handle('chat:interrupt', async (_event, conversationId: string) => {
    await manager.interrupt(conversationId)
  })

  ipcMain.handle('chat:stop', async (_event, conversationId: string) => {
    manager.close(conversationId)
  })

  ipcMain.handle('chat:permission', async (_event, reply: PermissionReply) => {
    await manager.answerPermission(reply)
  })

  ipcMain.handle('settings:permission-mode', async (_event, mode: PermissionMode) => {
    configStore.update({ permissionMode: mode, permissionModeChosen: true })
    await manager.setPermissionMode(mode)
  })

  ipcMain.handle('settings:model', async (_event, model: string | null) => {
    configStore.update({ model })
    await manager.setModel(model)
  })

  ipcMain.handle('settings:theme', async (_event, theme: ThemePreference) => {
    configStore.update({ theme })
    applyTheme(theme)
  })

  ipcMain.handle('settings:onboarded', async (_event, value: boolean) => {
    configStore.update({ onboarded: value })
  })

  ipcMain.handle('logs:open', async () => {
    const file = getLogPath()
    if (fs.existsSync(file)) shell.showItemInFolder(file)
    else await shell.openPath(path.dirname(file))
  })

  ipcMain.handle('logs:tail', async () => readLogTail())

  ipcMain.handle('shell:open-external', async (_event, url: string) => {
    try {
      const parsed = new URL(url)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return
      await shell.openExternal(url)
    } catch {
      /* URL invalide : on ignore */
    }
  })

  ipcMain.handle('window:show', async () => {
    const window = BrowserWindow.getAllWindows()[0]
    if (window) {
      window.show()
      window.focus()
    }
  })

  ipcMain.handle('window:minimize', async () => {
    BrowserWindow.getFocusedWindow()?.minimize()
  })

  ipcMain.handle('window:toggle-maximize', async (): Promise<boolean> => {
    const window = BrowserWindow.getFocusedWindow()
    if (!window) return false
    if (window.isMaximized()) window.unmaximize()
    else window.maximize()
    return window.isMaximized()
  })

  ipcMain.handle('window:close', async () => {
    BrowserWindow.getFocusedWindow()?.close()
  })
}

/** Diffuse les événements du moteur vers l'interface. */
export function broadcastEngine(payload: unknown): void {
  broadcast('engine:event', payload)
}

export function broadcastAuth(payload: unknown): void {
  broadcast('auth:changed', payload)
}

export function broadcastConfig(payload: unknown): void {
  broadcast('config:changed', payload)
}

export function currentEnginePath(): string {
  return getClaudeExecutable()
}
