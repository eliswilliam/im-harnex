import { useEffect, useRef, useState, type JSX } from 'react'
import type { AttachmentInfo, PermissionMode } from '@shared/types'
import {
  ArrowUp,
  Check,
  Cpu,
  File,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  Map,
  Paperclip,
  Pencil,
  Shield,
  ShieldOff,
  Square,
  UserRound,
  X
} from 'lucide-react'
import { formatFileSize, kindFromName } from '@/lib/attachments'
import { SelectMenu } from './Menu'

interface ComposerProps {
  value: string
  onChange: (value: string) => void
  attachments: AttachmentInfo[]
  onAttachmentsChange: (attachments: AttachmentInfo[]) => void
  onSend: () => void
  onStop: () => void
  busy: boolean
  needsLogin: boolean
  onRequestLogin: () => void
  model: string | null
  onModelChange: (model: string | null) => void
  customProvider: boolean
  permissionMode: PermissionMode
  onPermissionModeChange: (mode: PermissionMode) => void
  projectName?: string | null
}

const MODEL_OPTIONS: Array<{ value: string | null; label: string; description: string }> = [
  { value: null, label: 'Modèle par défaut', description: 'Choisi automatiquement' },
  { value: 'sonnet', label: 'Sonnet 5', description: 'Rapide et équilibré' },
  { value: 'opus', label: 'Opus 5.5', description: 'Le plus capable' },
  { value: 'haiku', label: 'Haiku 5.5', description: 'Le plus rapide' }
]

const PERMISSION_OPTIONS: Array<{
  value: PermissionMode
  label: string
  description: string
  icon: JSX.Element
}> = [
  {
    value: 'default',
    label: 'Demander avant d’agir',
    description: 'Vous validez chaque action',
    icon: <Shield size={15} />
  },
  {
    value: 'acceptEdits',
    label: 'Accepter les modifications',
    description: 'Les fichiers sont modifiés sans confirmation',
    icon: <Pencil size={15} />
  },
  {
    value: 'plan',
    label: 'Planifier seulement',
    description: 'Claude décrit son plan sans agir',
    icon: <Map size={15} />
  },
  {
    value: 'bypassPermissions',
    label: 'Tout autoriser',
    description: 'Aucune confirmation — à utiliser avec prudence',
    icon: <ShieldOff size={15} />
  }
]

function permissionLabel(mode: PermissionMode): string {
  return PERMISSION_OPTIONS.find((option) => option.value === mode)?.label ?? 'Demander'
}

function modelLabel(model: string | null): string {
  return MODEL_OPTIONS.find((option) => option.value === model)?.label ?? 'Modèle par défaut'
}

function AttachmentIcon({ kind }: { kind: AttachmentInfo['kind'] }): JSX.Element {
  if (kind === 'image') return <FileImage size={13} />
  if (kind === 'video') return <FileVideo size={13} />
  if (kind === 'audio') return <FileAudio size={13} />
  if (kind === 'document') return <FileText size={13} />
  return <File size={13} />
}

export function Composer({
  value,
  onChange,
  attachments,
  onAttachmentsChange,
  onSend,
  onStop,
  busy,
  needsLogin,
  onRequestLogin,
  model,
  onModelChange,
  customProvider,
  permissionMode,
  onPermissionModeChange,
  projectName
}: ComposerProps): JSX.Element {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const composing = useRef(false)
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    const textarea = textareaRef.current
    if (!textarea) return
    textarea.style.height = 'auto'
    textarea.style.height = `${Math.min(textarea.scrollHeight, 220)}px`
  }, [value])

  useEffect(() => {
    if (!busy) textareaRef.current?.focus()
  }, [busy])

  const canSend = (value.trim().length > 0 || attachments.length > 0) && !busy && !needsLogin

  const mergeAttachments = (incoming: AttachmentInfo[]): void => {
    onAttachmentsChange([
      ...attachments,
      ...incoming.filter(
        (next) => !attachments.some((current) => current.path.toLowerCase() === next.path.toLowerCase())
      )
    ])
  }

  const addFiles = (files: File[]): void => {
    const incoming: AttachmentInfo[] = []
    for (const file of files) {
      try {
        const filePath = window.atelier.getPathForFile(file)
        if (!filePath) continue
        incoming.push({
          path: filePath,
          name: file.name || 'fichier',
          size: file.size,
          kind: kindFromName(file.name)
        })
      } catch {
        /* Fichier virtuel (navigateur, e-mail) : ignoré. */
      }
    }
    if (incoming.length > 0) mergeAttachments(incoming)
  }

  const pickFiles = (): void => fileInputRef.current?.click()

  const onFileInput = (event: React.ChangeEvent<HTMLInputElement>): void => {
    addFiles([...(event.target.files ?? [])])
    // Permet de sélectionner à nouveau le même fichier plus tard.
    event.target.value = ''
  }

  const dropFiles = (event: React.DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    setDragging(false)
    if (busy) return
    addFiles([...event.dataTransfer.files])
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === 'Enter' && !event.shiftKey && !composing.current) {
      event.preventDefault()
      if (canSend) onSend()
    }
  }

  return (
    <div className="composer-wrap">
      {needsLogin ? (
        <div className="composer-login">
          <UserRound size={16} />
          <span>Connectez-vous avec votre clé API pour commencer.</span>
          <button className="btn btn-secondary btn-sm" onClick={onRequestLogin}>
            Se connecter
          </button>
        </div>
      ) : null}

      <div
        className={`composer${busy ? ' is-busy' : ''}${dragging ? ' is-dragging' : ''}`}
        onDragOver={(event) => {
          if (!busy && event.dataTransfer.types.includes('Files')) {
            event.preventDefault()
            setDragging(true)
          }
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
        }}
        onDrop={dropFiles}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="composer-file-input"
          onChange={onFileInput}
          tabIndex={-1}
          aria-hidden="true"
        />

        {dragging ? <div className="composer-drop">Déposez vos fichiers ici</div> : null}

        {attachments.length > 0 ? (
          <div className="composer-attachments">
            {attachments.map((attachment) => (
              <span className="attachment-chip" key={attachment.path} title={attachment.path}>
                <AttachmentIcon kind={attachment.kind} />
                <span className="attachment-name">{attachment.name}</span>
                <span className="attachment-size">{formatFileSize(attachment.size)}</span>
                <button
                  type="button"
                  className="attachment-remove"
                  onClick={() =>
                    onAttachmentsChange(
                      attachments.filter((item) => item.path !== attachment.path)
                    )
                  }
                  aria-label={`Retirer ${attachment.name}`}
                >
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
        ) : null}

        <textarea
          ref={textareaRef}
          className="composer-input"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          onCompositionStart={() => {
            composing.current = true
          }}
          onCompositionEnd={() => {
            composing.current = false
          }}
          placeholder={
            needsLogin
              ? 'Connectez-vous pour commencer…'
              : projectName
                ? `Demandez à Claude de faire quelque chose dans « ${projectName} »…`
                : 'Demandez à Claude de faire quelque chose…'
          }
          rows={1}
          disabled={busy}
          aria-label="Message à Claude"
        />

        <div className="composer-toolbar">
          <div className="composer-tools">
            <button
              type="button"
              className="composer-chip composer-attach"
              onClick={pickFiles}
              disabled={busy}
              title="Joindre des fichiers"
              aria-label="Joindre des fichiers"
            >
              <Paperclip size={14} />
              <span>Joindre</span>
            </button>

            {customProvider ? null : (
              <SelectMenu
                value={model}
                options={MODEL_OPTIONS.map((option) => ({ ...option }))}
                onChange={onModelChange}
                ariaLabel="Choisir le modèle"
                trigger={
                  <span className="composer-chip">
                    <Cpu size={14} />
                    <span>{modelLabel(model)}</span>
                  </span>
                }
                className="chip-menu menu-up"
              />
            )}

            <SelectMenu
              value={permissionMode}
              options={PERMISSION_OPTIONS}
              onChange={onPermissionModeChange}
              ariaLabel="Choisir le niveau d’autorisation"
              trigger={
                <span
                  className={`composer-chip${permissionMode === 'bypassPermissions' ? ' chip-warning' : ''}`}
                >
                  {PERMISSION_OPTIONS.find((option) => option.value === permissionMode)?.icon}
                  <span>{permissionLabel(permissionMode)}</span>
                </span>
              }
              className="chip-menu permission-menu menu-up"
            />
          </div>

          <div className="composer-send">
            <span className="composer-hint">
              <kbd>↵</kbd> envoyer · <kbd>Maj ↵</kbd> nouvelle ligne
            </span>
            {busy ? (
              <button className="send-button send-stop" onClick={onStop} aria-label="Arrêter">
                <Square size={14} fill="currentColor" />
              </button>
            ) : (
              <button
                className="send-button"
                onClick={onSend}
                disabled={!canSend}
                aria-label="Envoyer"
              >
                <ArrowUp size={18} />
              </button>
            )}
          </div>
        </div>
      </div>

      <p className="composer-footnote">
        <Check size={12} /> Claude peut modifier des fichiers : vérifiez les actions proposées.
      </p>
    </div>
  )
}
