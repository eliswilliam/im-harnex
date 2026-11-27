import {
  app,
  BrowserWindow,
  Menu,
  nativeTheme,
  screen,
  shell,
  type MenuItemConstructorOptions
} from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type { ThemePreference } from '@shared/types'
import { checkAuth, onAuthChanged } from './auth'
import { configStore } from './config'
import { SessionManager } from './engine'
import {
  broadcastAuth,
  broadcastConfig,
  broadcastEngine,
  registerIpc
} from './ipc'
import { log } from './logger'

app.setName('Im Harnex')
app.setAppUserModelId('com.im.harnex')

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
}

let mainWindow: BrowserWindow | null = null

const manager = new SessionManager((payload) => broadcastEngine(payload))

function isDark(theme: ThemePreference): boolean {
  if (theme === 'dark') return true
  if (theme === 'light') return false
  return nativeTheme.shouldUseDarkColors
}

function applyTheme(theme: ThemePreference): void {
  nativeTheme.themeSource = theme
  if (!mainWindow || mainWindow.isDestroyed()) return
  mainWindow.setBackgroundColor(isDark(theme) ? '#1f1e1b' : '#f7f5ef')
}

function iconPath(): string | undefined {
  const candidates = app.isPackaged
    ? [path.join(process.resourcesPath, 'icon.ico')]
    : [path.join(app.getAppPath(), 'build', 'icon.ico')]
  return candidates.find((candidate) => fs.existsSync(candidate))
}

/** Reprend la configuration des anciens noms (« Igorate Motion », « Atelier ») au premier démarrage. */
function migrateUserData(): void {
  const current = app.getPath('userData')
  for (const oldName of ['Igorate Motion', 'Atelier']) {
    const previous = path.join(app.getPath('appData'), oldName)
    if (previous === current || !fs.existsSync(previous)) continue

    // Electron crée déjà le dossier userData (caches Chromium) avant `whenReady` :
    // on copie donc uniquement les fichiers de l'application qui manquent encore.
    let copied = 0
    for (const name of ['config.json', 'secret.bin']) {
      const source = path.join(previous, name)
      const target = path.join(current, name)
      if (!fs.existsSync(source) || fs.existsSync(target)) continue
      try {
        fs.mkdirSync(current, { recursive: true })
        fs.copyFileSync(source, target)
        copied += 1
      } catch (err) {
        log('Migration des données impossible pour', name, err)
      }
    }
    if (copied > 0) log('Données migrées depuis', previous)
  }
}

function validBounds(): { width: number; height: number; x?: number; y?: number } {
  const saved = configStore.get().windowBounds
  const area = screen.getPrimaryDisplay().workArea
  const width = Math.min(Math.max(saved?.width || 1280, 960), area.width)
  const height = Math.min(Math.max(saved?.height || 840, 640), area.height)

  if (typeof saved?.x === 'number' && typeof saved?.y === 'number') {
    const fits = screen.getAllDisplays().some((display) => {
      const bounds = display.workArea
      return (
        saved.x! >= bounds.x - 8 &&
        saved.y! >= bounds.y - 8 &&
        saved.x! + width <= bounds.x + bounds.width + 8 &&
        saved.y! + height <= bounds.y + bounds.height + 8
      )
    })
    if (fits) return { width, height, x: saved.x, y: saved.y }
    return {
      width,
      height,
      x: Math.round(area.x + (area.width - width) / 2),
      y: Math.round(area.y + (area.height - height) / 2)
    }
  }
  return { width, height }
}

function createWindow(): void {
  const bounds = validBounds()
  const theme = configStore.get().theme

  mainWindow = new BrowserWindow({
    ...bounds,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: 'Im Harnex',
    icon: iconPath(),
    backgroundColor: isDark(theme) ? '#1f1e1b' : '#f7f5ef',
    frame: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true
    }
  })

  const sendWindowState = (): void => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    mainWindow.webContents.send('window:state', mainWindow.isMaximized())
  }

  mainWindow.on('maximize', sendWindowState)
  mainWindow.on('unmaximize', sendWindowState)

  mainWindow.webContents.on('did-finish-load', () => {
    setTimeout(sendWindowState, 200)
  })

  mainWindow.once('ready-to-show', () => {
    if (configStore.get().windowBounds?.maximized) mainWindow?.maximize()
    mainWindow?.show()
    mainWindow?.focus()
    sendWindowState()
    log(
      'fenêtre',
      mainWindow?.getBounds(),
      'normale',
      mainWindow?.getNormalBounds(),
      'maximisée',
      mainWindow?.isMaximized(),
      'écrans',
      screen.getAllDisplays().map((display) => ({
        bounds: display.bounds,
        workArea: display.workArea,
        scaleFactor: display.scaleFactor
      }))
    )
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env.ELECTRON_RENDERER_URL
    if (devUrl && url.startsWith(devUrl)) return
    event.preventDefault()
    if (url.startsWith('https://') || url.startsWith('http://')) void shell.openExternal(url)
  })

  mainWindow.on('close', () => {
    if (!mainWindow) return
    const maximized = mainWindow.isMaximized()
    const normal = mainWindow.getNormalBounds()
    configStore.update({
      windowBounds: {
        x: normal.x,
        y: normal.y,
        width: normal.width,
        height: normal.height,
        maximized
      }
    })
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

function buildMenu(): void {
  const devItems: MenuItemConstructorOptions[] = app.isPackaged
    ? []
    : [
        { type: 'separator' },
        { role: 'reload', label: 'Recharger' },
        { role: 'toggleDevTools', label: 'Outils de développement' }
      ]

  const template: MenuItemConstructorOptions[] = [
    {
      label: 'Fichier',
      submenu: [{ role: 'quit', label: 'Quitter Im Harnex' }]
    },
    {
      label: 'Édition',
      submenu: [
        { role: 'undo', label: 'Annuler' },
        { role: 'redo', label: 'Rétablir' },
        { type: 'separator' },
        { role: 'cut', label: 'Couper' },
        { role: 'copy', label: 'Copier' },
        { role: 'paste', label: 'Coller' },
        { role: 'selectAll', label: 'Tout sélectionner' }
      ]
    },
    {
      label: 'Affichage',
      submenu: [
        { role: 'resetZoom', label: 'Taille normale' },
        { role: 'zoomIn', label: 'Agrandir' },
        { role: 'zoomOut', label: 'Réduire' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Plein écran' },
        ...devItems
      ]
    }
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

if (gotLock) {
  app.on('second-instance', () => {
    if (!mainWindow) {
      createWindow()
      return
    }
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  })

  app.whenReady().then(async () => {
    migrateUserData()
    configStore.load()
    nativeTheme.themeSource = configStore.get().theme
    buildMenu()
    registerIpc({ manager, applyTheme })
    createWindow()

    onAuthChanged((auth) => broadcastAuth(auth))
    configStore.onChange((config) => broadcastConfig(config))
    nativeTheme.on('updated', () => applyTheme(configStore.get().theme))

    try {
      const auth = await checkAuth()
      broadcastAuth(auth)
    } catch (err) {
      log('Vérification de la connexion impossible', err)
    }
  })

  app.on('window-all-closed', () => {
    manager.closeAll()
    app.quit()
  })

  app.on('before-quit', () => {
    manager.closeAll()
  })

  process.on('uncaughtException', (err) => {
    log('Exception non gérée', err)
  })
  process.on('unhandledRejection', (reason) => {
    log('Promesse rejetée non gérée', reason)
  })
}
