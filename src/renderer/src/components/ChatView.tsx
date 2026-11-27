import { useEffect, useRef, useState, type JSX } from 'react'
import type {
  AttachmentInfo,
  ConversationSummary,
  PermissionDecision,
  PermissionMode,
  Project
} from '@shared/types'
import {
  AlertCircle,
  ArrowDown,
  FileSpreadsheet,
  FolderOpen,
  MessageSquareText,
  Sparkles,
  Wand2
} from 'lucide-react'
import type { ConversationUiState } from '@/lib/conversationState'
import { pendingPermissions } from '@/lib/conversationState'
import { AssistantMessage, UserMessage } from './Message'
import { PermissionCard } from './PermissionCard'
import { Composer } from './Composer'
import { Mark } from './Logo'
import { formatCost, formatDuration, shortenPath } from '@/lib/utils'

interface ChatViewProps {
  state: ConversationUiState | null
  activeId: string | null
  conversation: ConversationSummary | null
  project: Project | null
  draft: string
  onDraftChange: (value: string) => void
  attachments: AttachmentInfo[]
  onAttachmentsChange: (attachments: AttachmentInfo[]) => void
  onSend: () => void
  onStop: () => void
  onDecidePermission: (requestId: string, decision: PermissionDecision) => void
  busy: boolean
  needsLogin: boolean
  onRequestLogin: () => void
  model: string | null
  onModelChange: (model: string | null) => void
  customProvider: boolean
  permissionMode: PermissionMode
  onPermissionModeChange: (mode: PermissionMode) => void
  onPickProject: () => void
  onOpenFolder: () => void
  loading: boolean
}

const SUGGESTIONS = [
  {
    icon: <FolderOpen size={18} />,
    title: 'Ranger mes fichiers',
    text: 'Trie les fichiers de ce dossier et propose un rangement clair.'
  },
  {
    icon: <MessageSquareText size={18} />,
    title: 'Rédiger un document',
    text: 'Écris un document à partir de mes notes ou de mes idées.'
  },
  {
    icon: <FileSpreadsheet size={18} />,
    title: 'Créer un tableau de suivi',
    text: 'Crée un tableur pour suivre mes tâches, mon budget ou mes projets.'
  }
]

export function ChatView({
  state,
  activeId,
  conversation,
  project,
  draft,
  onDraftChange,
  attachments,
  onAttachmentsChange,
  onSend,
  onStop,
  onDecidePermission,
  busy,
  needsLogin,
  onRequestLogin,
  model,
  onModelChange,
  customProvider,
  permissionMode,
  onPermissionModeChange,
  onPickProject,
  onOpenFolder,
  loading
}: ChatViewProps): JSX.Element {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [atBottom, setAtBottom] = useState(true)
  const messages = state?.messages ?? []
  const pending = state ? pendingPermissions(state) : []
  const lastTextLength = messages.length
    ? messages[messages.length - 1].blocks.reduce((sum, block) => {
        if (block.type === 'text' || block.type === 'thinking') return sum + block.text.length
        return sum
      }, 0)
    : 0

  useEffect(() => {
    const element = scrollRef.current
    if (!element || !atBottom) return
    element.scrollTop = element.scrollHeight
  }, [messages.length, lastTextLength, pending.length, atBottom])

  useEffect(() => {
    const element = scrollRef.current
    if (element) {
      element.scrollTop = element.scrollHeight
    }
    setAtBottom(true)
  }, [activeId])

  const handleScroll = (): void => {
    const element = scrollRef.current
    if (!element) return
    setAtBottom(element.scrollHeight - element.scrollTop - element.clientHeight < 140)
  }

  const scrollToBottom = (): void => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
    setAtBottom(true)
  }

  const showWelcome = messages.length === 0 && !loading

  return (
    <main className="main">
      <header className="chat-header">
        <div className="chat-heading">
          <h1>{conversation?.title ?? (activeId ? 'Nouvelle conversation' : 'Im Harnex')}</h1>
          {project ? (
            <button className="chat-path" onClick={onOpenFolder} title="Ouvrir le dossier">
              <FolderOpen size={13} />
              {shortenPath(project.path, 58)}
            </button>
          ) : (
            <button className="chat-path" onClick={onPickProject}>
              <FolderOpen size={13} />
              Choisir un dossier de travail
            </button>
          )}
        </div>
        <div className="chat-header-actions">
          {state?.sessionId ? (
            <span className="session-badge" title={state.sessionId}>
              <span className="session-dot" />
              {!customProvider && state.model ? state.model.replace(/^claude-/, '') : 'Claude'}
            </span>
          ) : null}
        </div>
      </header>

      <div className="chat-scroll" ref={scrollRef} onScroll={handleScroll}>
        <div className="chat-column">
          {showWelcome ? (
            <Welcome
              project={project}
              onPickProject={onPickProject}
              onSuggestion={(text) => onDraftChange(text)}
            />
          ) : (
            <>
              {state?.notices.length ? (
                <div className="notices">
                  {state.notices.map((notice) => (
                    <div key={notice.id} className={`notice notice-${notice.level}`}>
                      <AlertCircle size={14} />
                      <span>{notice.message}</span>
                    </div>
                  ))}
                </div>
              ) : null}

              <div className="messages">
                {messages.map((message) =>
                  message.role === 'user' ? (
                    <UserMessage key={message.id} message={message} />
                  ) : (
                    <AssistantMessage
                      key={message.id}
                      message={message}
                      tools={state?.tools ?? {}}
                    />
                  )
                )}
              </div>

              {pending.map((request) => (
                <PermissionCard
                  key={request.requestId}
                  request={request}
                  onDecide={onDecidePermission}
                />
              ))}

              {state?.result ? (
                <div className={`turn-footer${state.result.isError ? ' turn-footer-error' : ''}`}>
                  {state.result.isError ? (
                    <>
                      <AlertCircle size={13} />
                      <span>{state.result.error ?? 'La requête a échoué.'}</span>
                    </>
                  ) : (
                    <>
                      <span>Terminé en {formatDuration(state.result.durationMs)}</span>
                      {formatCost(state.result.costUsd) ? (
                        <span className="turn-cost">{formatCost(state.result.costUsd)}</span>
                      ) : null}
                    </>
                  )}
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>

      {!atBottom && !showWelcome ? (
        <button className="scroll-bottom" onClick={scrollToBottom} aria-label="Aller en bas">
          <ArrowDown size={16} />
        </button>
      ) : null}

      <div className="composer-dock">
        <Composer
          value={draft}
          onChange={onDraftChange}
          attachments={attachments}
          onAttachmentsChange={onAttachmentsChange}
          onSend={onSend}
          onStop={onStop}
          busy={busy}
          needsLogin={needsLogin}
          onRequestLogin={onRequestLogin}
          model={model}
          onModelChange={onModelChange}
          customProvider={customProvider}
          permissionMode={permissionMode}
          onPermissionModeChange={onPermissionModeChange}
          projectName={project?.name}
        />
      </div>
    </main>
  )
}

function Welcome({
  project,
  onPickProject,
  onSuggestion
}: {
  project: Project | null
  onPickProject: () => void
  onSuggestion: (text: string) => void
}): JSX.Element {
  return (
    <div className="welcome">
      <div className="welcome-mark">
        <Mark size={44} />
      </div>
      <h2 className="welcome-title">Bonjour.</h2>
      <p className="welcome-subtitle">
        {project
          ? `Que faisons-nous dans « ${project.name} » aujourd’hui ?`
          : 'Choisissez un dossier, puis demandez-moi ce que vous voulez.'}
      </p>

      {!project ? (
        <button className="btn btn-primary welcome-cta" onClick={onPickProject}>
          <FolderOpen size={16} />
          Choisir un dossier
        </button>
      ) : null}

      <div className="suggestion-grid">
        {SUGGESTIONS.map((suggestion) => (
          <button
            className="suggestion-card"
            key={suggestion.title}
            onClick={() => onSuggestion(suggestion.text)}
          >
            <span className="suggestion-icon">{suggestion.icon}</span>
            <span className="suggestion-title">{suggestion.title}</span>
            <span className="suggestion-text">{suggestion.text}</span>
            <span className="suggestion-arrow">
              <Wand2 size={13} />
            </span>
          </button>
        ))}
      </div>

      <div className="welcome-foot">
        <Sparkles size={14} />
        <span>
          Claude travaille directement dans le dossier choisi. Vous gardez le contrôle : chaque
          modification peut être acceptée ou refusée.
        </span>
      </div>
    </div>
  )
}
