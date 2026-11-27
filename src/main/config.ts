import { app, safeStorage } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type { AppConfig, Project, ThemePreference, PermissionMode } from '@shared/types'
import { cleanBaseUrl, DEFAULT_API_BASE_URL, DEFAULT_API_MODEL } from '@shared/defaults'
import { log } from './logger'

function defaults(): AppConfig {
  return {
    projects: [],
    lastProjectPath: null,
    lastConversationByProject: {},
    model: null,
    permissionMode: 'bypassPermissions',
    permissionModeChosen: false,
    theme: 'system',
    onboarded: false,
    hasApiKey: false,
    apiBaseUrl: null,
    apiModel: null,
    providerConfigured: false
  }
}

function configFile(): string {
  return path.join(app.getPath('userData'), 'config.json')
}

function secretFile(): string {
  return path.join(app.getPath('userData'), 'secret.bin')
}

function toProject(folderPath: string, previous?: Project): Project {
  const normalized = path.resolve(folderPath)
  return {
    path: normalized,
    name: path.basename(normalized) || normalized,
    addedAt: previous?.addedAt ?? Date.now(),
    lastOpenedAt: previous?.lastOpenedAt ?? Date.now()
  }
}

function sanitize(raw: unknown): AppConfig {
  const base = defaults()
  if (!raw || typeof raw !== 'object') return base
  const value = raw as Partial<AppConfig>

  const projects = Array.isArray(value.projects)
    ? value.projects
        .filter((p): p is Project => Boolean(p && typeof p.path === 'string'))
        .map((p) => toProject(p.path, p))
    : []

  const theme: ThemePreference =
    value.theme === 'light' || value.theme === 'dark' || value.theme === 'system'
      ? value.theme
      : 'system'

  const permissionMode: PermissionMode = (
    ['default', 'acceptEdits', 'plan', 'bypassPermissions', 'auto'] as const
  ).includes(value.permissionMode as PermissionMode)
    ? (value.permissionMode as PermissionMode)
    : base.permissionMode

  return {
    ...base,
    projects,
    lastProjectPath:
      typeof value.lastProjectPath === 'string' ? value.lastProjectPath : projects[0]?.path ?? null,
    lastConversationByProject:
      value.lastConversationByProject && typeof value.lastConversationByProject === 'object'
        ? value.lastConversationByProject
        : {},
    model: typeof value.model === 'string' && value.model ? value.model : null,
    permissionMode,
    permissionModeChosen: value.permissionModeChosen === true,
    theme,
    onboarded: value.onboarded === true,
    hasApiKey: typeof value.hasApiKey === 'boolean' ? value.hasApiKey : false,
    apiBaseUrl: (() => {
      const baseUrl = cleanBaseUrl(value.apiBaseUrl)
      return baseUrl && /^https?:\/\//i.test(baseUrl) ? baseUrl : null
    })(),
    apiModel: typeof value.apiModel === 'string' && value.apiModel.trim() ? value.apiModel.trim() : null,
    providerConfigured: value.providerConfigured === true,
    windowBounds:
      value.windowBounds && typeof value.windowBounds === 'object'
        ? value.windowBounds
        : undefined
  }
}

class ConfigStore {
  private data: AppConfig = defaults()
  private listeners = new Set<(config: AppConfig) => void>()
  private apiKey: string | null = null

  load(): void {
    try {
      const raw = fs.readFileSync(configFile(), 'utf8')
      this.data = sanitize(JSON.parse(raw))
    } catch {
      this.data = defaults()
    }
    this.apiKey = this.readSecret()
    this.data.hasApiKey = Boolean(this.apiKey)

    // « Demander avant d'agir » était l'ancienne valeur par défaut : une
    // configuration qui la porte n'exprime pas forcément un choix. On applique
    // une seule fois le mode par défaut actuel, « Tout autoriser ».
    if (!this.data.permissionModeChosen) {
      this.data.permissionMode = 'bypassPermissions'
      this.data.permissionModeChosen = true
      this.persist()
    }

    // Une clé déjà enregistrée qui n'est pas une clé Anthropic (elle ne commence
    // pas par « sk-ant- ») est automatiquement routée vers DeepSeek.
    if (this.apiKey && !this.data.providerConfigured) {
      if (!this.data.apiBaseUrl && !this.apiKey.startsWith('sk-ant-')) {
        this.data.apiBaseUrl = DEFAULT_API_BASE_URL
        this.data.apiModel = DEFAULT_API_MODEL
        log('Fournisseur par défaut appliqué :', DEFAULT_API_BASE_URL, DEFAULT_API_MODEL)
      }
      this.data.providerConfigured = true
      this.persist()
    }
  }

  get(): AppConfig {
    return this.data
  }

  update(patch: Partial<AppConfig>): AppConfig {
    this.data = { ...this.data, ...patch }
    this.persist()
    for (const listener of this.listeners) listener(this.data)
    return this.data
  }

  onChange(listener: (config: AppConfig) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  addProject(folderPath: string): Project {
    const existing = this.data.projects.find(
      (p) => p.path.toLowerCase() === path.resolve(folderPath).toLowerCase()
    )
    let project: Project
    if (existing) {
      project = { ...existing, lastOpenedAt: Date.now() }
      this.data.projects = this.data.projects.map((p) => (p.path === existing.path ? project : p))
    } else {
      project = toProject(folderPath)
      this.data.projects = [project, ...this.data.projects]
    }
    this.data.lastProjectPath = project.path
    this.persist()
    this.emit()
    return project
  }

  removeProject(folderPath: string): void {
    this.data.projects = this.data.projects.filter((p) => p.path !== folderPath)
    const remaining = this.data.lastConversationByProject
    delete remaining[folderPath]
    if (this.data.lastProjectPath === folderPath) {
      this.data.lastProjectPath = this.data.projects[0]?.path ?? null
    }
    this.persist()
    this.emit()
  }

  setLastProject(folderPath: string): void {
    this.data.lastProjectPath = folderPath
    const project = this.data.projects.find((p) => p.path === folderPath)
    if (project) project.lastOpenedAt = Date.now()
    this.persist()
    this.emit()
  }

  setLastConversation(folderPath: string, conversationId: string): void {
    this.data.lastConversationByProject = {
      ...this.data.lastConversationByProject,
      [folderPath]: conversationId
    }
    this.persist()
  }

  getApiKey(): string | null {
    return this.apiKey
  }

  setApiKey(key: string | null): void {
    this.apiKey = key && key.trim() ? key.trim() : null
    try {
      if (!this.apiKey) {
        fs.rmSync(secretFile(), { force: true })
      } else if (safeStorage.isEncryptionAvailable()) {
        fs.mkdirSync(path.dirname(secretFile()), { recursive: true })
        fs.writeFileSync(secretFile(), safeStorage.encryptString(this.apiKey))
      } else {
        // Cas rare (session Windows sans DPAPI) : le secret reste lisible par
        // le compte utilisateur, jamais transmis ailleurs.
        fs.writeFileSync(secretFile(), Buffer.from(this.apiKey, 'utf8'))
        log('safeStorage indisponible : la clé API est stockée sans chiffrement OS.')
      }
    } catch (err) {
      log('Échec de l’écriture de la clé API', err)
    }
    this.data.hasApiKey = Boolean(this.apiKey)
    this.persist()
    this.emit()
  }

  private readSecret(): string | null {
    try {
      const raw = fs.readFileSync(secretFile())
      if (safeStorage.isEncryptionAvailable()) {
        try {
          return safeStorage.decryptString(raw)
        } catch {
          return raw.toString('utf8')
        }
      }
      return raw.toString('utf8')
    } catch {
      return null
    }
  }

  private emit(): void {
    for (const listener of this.listeners) listener(this.data)
  }

  private persist(): void {
    try {
      const file = configFile()
      fs.mkdirSync(path.dirname(file), { recursive: true })
      const tmp = `${file}.tmp`
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8')
      fs.renameSync(tmp, file)
    } catch (err) {
      log('Échec de l’écriture de la configuration', err)
    }
  }
}

export const configStore = new ConfigStore()
