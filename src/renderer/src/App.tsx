import { useCallback, useEffect, useRef, useState, type JSX } from 'react'
import type {
  AppState,
  AttachmentInfo,
  ConversationSummary,
  PermissionDecision,
  PermissionMode,
  Project,
  ThemePreference
} from '@shared/types'
import { SettingsModal } from './components/SettingsModal'
import { LoginModal } from './components/LoginModal'
import { Onboarding } from './components/Onboarding'
import { Sidebar } from './components/Sidebar'
import { ChatView } from './components/ChatView'
import { TitleBar } from './components/TitleBar'
import { Modal } from './components/Modal'
import { Mark } from './components/Logo'
import {
  appendUserMessage,
  applyEngineEvent,
  createConversationState,
  hydrateConversation,
  removeNotice,
  resolvePermissionLocally,
  type ConversationUiState
} from './lib/conversationState'
import { buildAttachments } from './lib/attachments'
import { newId } from './lib/utils'

export default function App(): JSX.Element {
  const [appState, setAppState] = useState<AppState | null>(null)
  const [bootError, setBootError] = useState<string | null>(null)
  const [booted, setBooted] = useState(false)

  const [project, setProject] = useState<Project | null>(null)
  const [conversations, setConversations] = useState<ConversationSummary[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [states, setStates] = useState<Record<string, ConversationUiState>>({})
  const [draft, setDraft] = useState('')
  const [attachments, setAttachments] = useState<AttachmentInfo[]>([])
  const [theme, setTheme] = useState<ThemePreference>('system')
  const [loadingConversation, setLoadingConversation] = useState(false)

  const [settingsOpen, setSettingsOpen] = useState(false)
  const [loginOpen, setLoginOpen] = useState(false)
  const [onboarding, setOnboarding] = useState(false)
  const [renameTarget, setRenameTarget] = useState<ConversationSummary | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<ConversationSummary | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const projectRef = useRef<Project | null>(null)
  const activeIdRef = useRef<string | null>(null)
  const statesRef = useRef<Record<string, ConversationUiState>>({})
  const refreshTimer = useRef<number | null>(null)
  const toastTimer = useRef<number | null>(null)

  projectRef.current = project
  activeIdRef.current = activeId
  statesRef.current = states

  const showToast = useCallback((message: string) => {
    setToast(message)
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 6000)
  }, [])

  /* ---------------------------------------------------------------- */
  /* Démarrage                                                         */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const state = await window.atelier.getState()
        if (cancelled) return
        setAppState(state)
        setTheme(state.config.theme)
        setOnboarding(!state.config.onboarded)
        const last =
          state.config.projects.find((item) => item.path === state.config.lastProjectPath) ??
          state.config.projects[0] ??
          null
        setProject(last)
        projectRef.current = last
        if (last) {
          const list = await window.atelier.listConversations(last.path)
          if (!cancelled) setConversations(list)
        }
      } catch (err) {
        if (!cancelled) setBootError(String(err))
      } finally {
        if (!cancelled) setBooted(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const root = document.documentElement
    if (theme === 'system') root.removeAttribute('data-theme')
    else root.setAttribute('data-theme', theme)
  }, [theme])

  /* ---------------------------------------------------------------- */
  /* Événements                                                        */
  /* ---------------------------------------------------------------- */

  const refreshConversations = useCallback(async () => {
    const current = projectRef.current
    if (!current) return
    try {
      const list = await window.atelier.listConversations(current.path)
      setConversations(list)
    } catch {
      /* silencieux */
    }
  }, [])

  const scheduleRefresh = useCallback(
    (delay = 800) => {
      if (refreshTimer.current) window.clearTimeout(refreshTimer.current)
      refreshTimer.current = window.setTimeout(() => void refreshConversations(), delay)
    },
    [refreshConversations]
  )

  useEffect(() => {
    const offEngine = window.atelier.onEngineEvent(({ conversationId, event }) => {
      setStates((previous) => {
        const base =
          previous[conversationId] ??
          createConversationState(conversationId, projectRef.current?.path ?? '')
        return { ...previous, [conversationId]: applyEngineEvent(base, event) }
      })
      if (event.kind === 'result' || event.kind === 'init') scheduleRefresh(700)
    })

    const offAuth = window.atelier.onAuthChanged((auth) => {
      setAppState((previous) => (previous ? { ...previous, auth } : previous))
    })

    const offConfig = window.atelier.onConfigChanged((config) => {
      setAppState((previous) => (previous ? { ...previous, config } : previous))
      setTheme(config.theme)
    })

    return () => {
      offEngine()
      offAuth()
      offConfig()
    }
  }, [scheduleRefresh])

  const activeState = activeId ? states[activeId] ?? null : null
  const noticesKey = activeState?.notices.map((notice) => notice.id).join(',') ?? ''

  useEffect(() => {
    if (!activeId || !activeState?.notices.length) return
    const timers = activeState.notices.map((notice) =>
      window.setTimeout(
        () => {
          setStates((previous) => {
            const current = previous[activeId]
            if (!current) return previous
            return { ...previous, [activeId]: removeNotice(current, notice.id) }
          })
        },
        notice.level === 'error' ? 30_000 : 8000
      )
    )
    return () => timers.forEach((timer) => window.clearTimeout(timer))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noticesKey, activeId])

  /* ---------------------------------------------------------------- */
  /* Projets et conversations                                          */
  /* ---------------------------------------------------------------- */

  const pickProject = useCallback(async (): Promise<Project | null> => {
    const picked = await window.atelier.pickProject()
    if (!picked) return null
    setProject(picked)
    projectRef.current = picked
    setActiveId(null)
    activeIdRef.current = null
    setDraft('')
    setAttachments([])
    setConversations([])
    const list = await window.atelier.listConversations(picked.path)
    setConversations(list)
    return picked
  }, [])

  const selectProject = useCallback(async (folderPath: string) => {
    const selected = await window.atelier.addProject(folderPath)
    setProject(selected)
    projectRef.current = selected
    setActiveId(null)
    activeIdRef.current = null
    setDraft('')
    setAttachments([])
    setConversations([])
    const list = await window.atelier.listConversations(selected.path)
    setConversations(list)
  }, [])

  const newConversation = useCallback(async () => {
    let current = projectRef.current
    if (!current) current = await pickProject()
    if (!current) return
    const proj = current
    const id = await window.atelier.newConversation(proj.path)
    setStates((previous) => ({
      ...previous,
      [id]: createConversationState(id, proj.path)
    }))
    setActiveId(id)
    activeIdRef.current = id
    setDraft('')
    setAttachments([])
    requestAnimationFrame(() => {
      document.querySelector<HTMLTextAreaElement>('.composer-input')?.focus()
    })
  }, [pickProject])

  const openConversation = useCallback(async (conversation: ConversationSummary) => {
    const current = projectRef.current
    if (!current) return
    if (activeIdRef.current === conversation.id) return
    setActiveId(conversation.id)
    activeIdRef.current = conversation.id
    setDraft('')
    setAttachments([])
    if (statesRef.current[conversation.id]?.loaded) return
    setLoadingConversation(true)
    try {
      const snapshot = await window.atelier.loadConversation(current.path, conversation.id)
      setStates((previous) => {
        const base = previous[conversation.id] ?? createConversationState(conversation.id, current.path)
        return { ...previous, [conversation.id]: hydrateConversation(base, snapshot) }
      })
    } catch (err) {
      showToast(`Impossible de lire cette conversation : ${String(err)}`)
    } finally {
      setLoadingConversation(false)
    }
  }, [showToast])

  /* ---------------------------------------------------------------- */
  /* Envoi et permissions                                              */
  /* ---------------------------------------------------------------- */

  const send = useCallback(async () => {
    let current = projectRef.current
    if (!current) current = await pickProject()
    if (!current) return
    const proj = current
    const text = draft.trim()
    const pending = attachments
    if (!text && pending.length === 0) return

    let id = activeIdRef.current
    if (!id) {
      id = await window.atelier.newConversation(proj.path)
      setActiveId(id)
      activeIdRef.current = id
      setStates((previous) => ({
        ...previous,
        [id!]: previous[id!] ?? createConversationState(id!, proj.path)
      }))
    }

    const conversationId = id
    const messageId = newId()
    const prepared = buildAttachments(conversationId, messageId, pending)
    const body = text || (pending.length > 0 ? 'Voici les fichiers joints.' : '')
    const finalText = body ? `${body}\n\n${prepared.section}` : prepared.section

    setDraft('')
    setAttachments([])
    setStates((previous) => {
      const base = previous[conversationId] ?? createConversationState(conversationId, proj.path)
      return {
        ...previous,
        [conversationId]: appendUserMessage(base, finalText, messageId)
      }
    })

    try {
      await window.atelier.send(conversationId, proj.path, finalText, prepared.copies)
    } catch (err) {
      setStates((previous) => {
        const base = previous[conversationId] ?? createConversationState(conversationId, proj.path)
        return {
          ...previous,
          [conversationId]: applyEngineEvent(base, {
            kind: 'notice',
            level: 'error',
            message: `Impossible de démarrer la conversation : ${String(err)}`
          })
        }
      })
    }
    scheduleRefresh(1200)
  }, [attachments, draft, pickProject, scheduleRefresh])

  const stop = useCallback(async () => {
    const id = activeIdRef.current
    if (id) await window.atelier.interrupt(id)
  }, [])

  const decidePermission = useCallback(
    async (requestId: string, decision: PermissionDecision) => {
      const id = activeIdRef.current
      if (!id) return
      setStates((previous) => {
        const current = previous[id]
        if (!current) return previous
        return {
          ...previous,
          [id]: resolvePermissionLocally(
            current,
            requestId,
            decision === 'deny' ? 'denied' : 'allowed'
          )
        }
      })
      await window.atelier.answerPermission({ requestId, decision })
    },
    []
  )

  /* ---------------------------------------------------------------- */
  /* Réglages                                                          */
  /* ---------------------------------------------------------------- */

  const changeTheme = useCallback((next: ThemePreference) => {
    setTheme(next)
    void window.atelier.setTheme(next)
  }, [])

  const changePermissionMode = useCallback((mode: PermissionMode) => {
    setAppState((previous) =>
      previous ? { ...previous, config: { ...previous.config, permissionMode: mode } } : previous
    )
    void window.atelier.setPermissionMode(mode)
  }, [])

  const changeModel = useCallback((model: string | null) => {
    setAppState((previous) =>
      previous ? { ...previous, config: { ...previous.config, model } } : previous
    )
    void window.atelier.setModel(model)
  }, [])

  const logout = useCallback(async () => {
    const auth = await window.atelier.logout()
    setAppState((previous) => (previous ? { ...previous, auth } : previous))
  }, [])

  const finishOnboarding = useCallback(() => {
    setOnboarding(false)
    void window.atelier.setOnboarded(true)
  }, [])

  /* ---------------------------------------------------------------- */
  /* Renommer / supprimer                                              */
  /* ---------------------------------------------------------------- */

  const askRename = useCallback((conversation: ConversationSummary) => {
    setRenameTarget(conversation)
    setRenameValue(conversation.title)
  }, [])

  const submitRename = useCallback(async () => {
    const target = renameTarget
    const current = projectRef.current
    if (!target || !current) return
    const title = renameValue.trim()
    if (!title) return
    try {
      await window.atelier.renameConversation(current.path, target.id, title)
      setConversations((previous) =>
        previous.map((item) => (item.id === target.id ? { ...item, title } : item))
      )
    } catch (err) {
      showToast(`Renommage impossible : ${String(err)}`)
    }
    setRenameTarget(null)
  }, [renameTarget, renameValue, showToast])

  const confirmDelete = useCallback(async () => {
    const target = deleteTarget
    const current = projectRef.current
    if (!target || !current) return
    try {
      await window.atelier.deleteConversation(current.path, target.id)
      setConversations((previous) => previous.filter((item) => item.id !== target.id))
      setStates((previous) => {
        const next = { ...previous }
        delete next[target.id]
        return next
      })
      if (activeIdRef.current === target.id) {
        setActiveId(null)
        activeIdRef.current = null
      }
    } catch (err) {
      showToast(`Suppression impossible : ${String(err)}`)
    }
    setDeleteTarget(null)
  }, [deleteTarget, showToast])

  /* ---------------------------------------------------------------- */
  /* Raccourcis                                                        */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      if (!(event.ctrlKey || event.metaKey)) return
      if (event.key.toLowerCase() === 'n') {
        event.preventDefault()
        void newConversation()
      }
      if (event.key === ',') {
        event.preventDefault()
        setSettingsOpen(true)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [newConversation])

  /* ---------------------------------------------------------------- */
  /* Rendu                                                             */
  /* ---------------------------------------------------------------- */

  if (!booted || !appState) {
    return (
      <div className="boot">
        <div className="boot-mark">
          <Mark size={44} />
        </div>
        {bootError ? (
          <p className="boot-error">{bootError}</p>
        ) : (
          <div className="typing" aria-label="Chargement">
            <span />
            <span />
            <span />
          </div>
        )}
      </div>
    )
  }

  const conversation = conversations.find((item) => item.id === activeId) ?? null
  const needsLogin = !appState.auth.loggedIn
  const busy = activeState?.busy ?? false

  return (
    <div className="app">
      <TitleBar />

      <div className="app-body">
        <Sidebar
          projects={appState.config.projects}
          project={project}
          conversations={conversations}
          activeId={activeId}
          auth={appState.auth}
          onPickProject={() => void pickProject()}
          onSelectProject={(path) => void selectProject(path)}
          onNewConversation={() => void newConversation()}
          onSelectConversation={(item) => void openConversation(item)}
          onRenameConversation={askRename}
          onDeleteConversation={(item) => setDeleteTarget(item)}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <ChatView
          state={activeState}
          activeId={activeId}
          conversation={conversation}
          project={project}
          draft={draft}
          onDraftChange={setDraft}
          attachments={attachments}
          onAttachmentsChange={setAttachments}
          onSend={() => void send()}
          onStop={() => void stop()}
          onDecidePermission={(requestId, decision) => void decidePermission(requestId, decision)}
          busy={busy}
          needsLogin={needsLogin}
          onRequestLogin={() => setLoginOpen(true)}
          model={appState.config.model}
          onModelChange={changeModel}
          customProvider={Boolean(appState.config.apiBaseUrl)}
          permissionMode={appState.config.permissionMode}
          onPermissionModeChange={changePermissionMode}
          onPickProject={() => void pickProject()}
          onOpenFolder={() => {
            if (project) void window.atelier.openFolder(project.path)
          }}
          loading={loadingConversation}
        />
      </div>

      {!appState.engineOk ? (
        <div className="engine-banner" role="alert">
          <strong>Le moteur Claude Code est introuvable.</strong>
          <span>{appState.engineError}</span>
          <button className="link-button" onClick={() => void window.atelier.openLogs()}>
            Ouvrir les journaux
          </button>
        </div>
      ) : null}

      {onboarding ? (
        <Onboarding
          auth={appState.auth}
          project={project}
          onLogin={() => setLoginOpen(true)}
          onPickProject={() => void pickProject()}
          onDone={finishOnboarding}
        />
      ) : null}

      {settingsOpen ? (
        <SettingsModal
          config={appState.config}
          auth={appState.auth}
          version={appState.version}
          onClose={() => setSettingsOpen(false)}
          onLogin={() => {
            setSettingsOpen(false)
            setLoginOpen(true)
          }}
          onLogout={() => void logout()}
          onTheme={changeTheme}
          onPermissionMode={changePermissionMode}
          onOpenLogs={() => void window.atelier.openLogs()}
        />
      ) : null}

      {loginOpen ? (
        <LoginModal
          config={appState.config}
          auth={appState.auth}
          onClose={() => setLoginOpen(false)}
          onDone={() => setLoginOpen(false)}
        />
      ) : null}

      {renameTarget ? (
        <Modal
          title="Renommer la conversation"
          onClose={() => setRenameTarget(null)}
          width={460}
          footer={
            <>
              <button className="btn btn-ghost" onClick={() => setRenameTarget(null)}>
                Annuler
              </button>
              <button
                className="btn btn-primary"
                onClick={() => void submitRename()}
                disabled={!renameValue.trim()}
              >
                Renommer
              </button>
            </>
          }
        >
          <input
            className="text-input"
            value={renameValue}
            onChange={(event) => setRenameValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void submitRename()
            }}
            autoFocus
          />
        </Modal>
      ) : null}

      {deleteTarget ? (
        <Modal
          title="Supprimer cette conversation ?"
          subtitle={deleteTarget.title}
          onClose={() => setDeleteTarget(null)}
          width={480}
          footer={
            <>
              <button className="btn btn-ghost" onClick={() => setDeleteTarget(null)}>
                Annuler
              </button>
              <button className="btn btn-danger" onClick={() => void confirmDelete()}>
                Supprimer
              </button>
            </>
          }
        >
          <p className="modal-paragraph">
            L’historique de cette conversation sera définitivement supprimé de cet ordinateur. Les
            fichiers déjà modifiés ne seront pas restaurés.
          </p>
        </Modal>
      ) : null}

      {toast ? <div className="toast">{toast}</div> : null}
    </div>
  )
}
