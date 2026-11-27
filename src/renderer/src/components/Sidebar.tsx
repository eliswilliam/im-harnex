import type { JSX } from 'react'
import type { AuthState, ConversationSummary, Project } from '@shared/types'
import {
  Check,
  Folder,
  FolderOpen,
  LogIn,
  MoreHorizontal,
  Pencil,
  Plus,
  Settings,
  Sparkles,
  Trash2
} from 'lucide-react'
import { ActionMenu, SelectMenu } from './Menu'
import { Mark } from './Logo'
import { groupConversations, relativeTime, shortenPath } from '@/lib/utils'

interface SidebarProps {
  projects: Project[]
  project: Project | null
  conversations: ConversationSummary[]
  activeId: string | null
  auth: AuthState | null
  onPickProject: () => void
  onSelectProject: (projectPath: string) => void
  onNewConversation: () => void
  onSelectConversation: (conversation: ConversationSummary) => void
  onRenameConversation: (conversation: ConversationSummary) => void
  onDeleteConversation: (conversation: ConversationSummary) => void
  onOpenSettings: () => void
}

export function Sidebar({
  projects,
  project,
  conversations,
  activeId,
  auth,
  onPickProject,
  onSelectProject,
  onNewConversation,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
  onOpenSettings
}: SidebarProps): JSX.Element {
  const groups = groupConversations(conversations)

  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <button className="new-chat" onClick={onNewConversation}>
          <Plus size={16} />
          <span>Nouvelle conversation</span>
          <kbd>Ctrl N</kbd>
        </button>

        <SelectMenu
          value={project?.path ?? null}
          options={[
            ...projects.map((item) => ({
              value: item.path,
              label: item.name,
              description: shortenPath(item.path, 38),
              icon: <Folder size={15} />
            })),
            {
              value: null,
              label: 'Ouvrir un autre dossier…',
              icon: <FolderOpen size={15} />
            }
          ]}
          onChange={(value) => {
            if (value === null) onPickProject()
            else onSelectProject(value)
          }}
          trigger={
            <span className="project-trigger">
              <span className="project-icon">
                <Folder size={15} />
              </span>
              <span className="project-text">
                <span className="project-name">{project?.name ?? 'Choisir un dossier'}</span>
                <span className="project-path">
                  {project ? shortenPath(project.path, 34) : 'Aucun dossier sélectionné'}
                </span>
              </span>
            </span>
          }
          ariaLabel="Changer de dossier"
          className="project-menu"
        />
      </div>

      <div className="sidebar-scroll">
        {conversations.length === 0 ? (
          <div className="sidebar-empty">
            <Sparkles size={17} />
            <p>Vos conversations apparaîtront ici.</p>
          </div>
        ) : (
          groups.map((group) => (
            <section className="conv-group" key={group.label}>
              <h4>{group.label}</h4>
              <ul>
                {group.items.map((conversation) => (
                  <li
                    key={conversation.id}
                    className={`conv-item${activeId === conversation.id ? ' is-active' : ''}`}
                  >
                    <button
                      className="conv-select"
                      onClick={() => onSelectConversation(conversation)}
                      title={conversation.title}
                    >
                      <span className="conv-title">{conversation.title}</span>
                      <span className="conv-meta">
                        {conversation.gitBranch ? (
                          <span className="conv-branch">{conversation.gitBranch}</span>
                        ) : null}
                        <span className="conv-time">{relativeTime(conversation.updatedAt)}</span>
                      </span>
                    </button>
                    <ActionMenu
                      className="conv-actions"
                      ariaLabel="Actions de la conversation"
                      trigger={<MoreHorizontal size={15} />}
                      items={[
                        {
                          label: 'Renommer',
                          icon: <Pencil size={14} />,
                          onSelect: () => onRenameConversation(conversation)
                        },
                        {
                          label: 'Supprimer',
                          icon: <Trash2 size={14} />,
                          danger: true,
                          onSelect: () => onDeleteConversation(conversation)
                        }
                      ]}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>

      <div className="sidebar-footer">
        {auth?.loggedIn ? (
          <button className="account-chip" onClick={onOpenSettings}>
            <span className="account-avatar">
              <Mark size={22} />
            </span>
            <span className="account-text">
              <span className="account-title">{auth.detail ?? 'Clé API'}</span>
              <span className="account-status">
                <Check size={11} /> Connecté
              </span>
            </span>
            <Settings size={15} className="account-settings" />
          </button>
        ) : (
          <button className="account-chip account-chip-offline" onClick={onOpenSettings}>
            <span className="account-avatar account-avatar-offline">
              <LogIn size={18} />
            </span>
            <span className="account-text">
              <span className="account-title">Se connecter</span>
              <span className="account-status">Clé API requise</span>
            </span>
            <Settings size={15} className="account-settings" />
          </button>
        )}
      </div>
    </aside>
  )
}
