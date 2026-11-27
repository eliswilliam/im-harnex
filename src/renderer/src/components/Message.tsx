import { useState, type JSX } from 'react'
import type { AttachmentInfo, ChatMessage, ToolState } from '@shared/types'
import {
  Check,
  Copy,
  File,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  Sparkles
} from 'lucide-react'
import { baseName, kindFromName, splitMessageAttachments } from '@/lib/attachments'
import { Markdown } from './Markdown'
import { ToolRow } from './ToolRow'

interface MessageProps {
  message: ChatMessage
  tools: Record<string, ToolState>
}

export function AssistantMessage({ message, tools }: MessageProps): JSX.Element {
  const [copied, setCopied] = useState(false)
  const text = message.blocks
    .filter((block) => block.type === 'text')
    .map((block) => (block.type === 'text' ? block.text : ''))
    .join('\n\n')

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      /* presse-papiers indisponible */
    }
  }

  const isEmpty = message.blocks.length === 0

  return (
    <article className="message message-assistant">
      <div className="assistant-body">
        {isEmpty && message.streaming ? (
          <div className="typing" aria-label="Claude réfléchit">
            <span />
            <span />
            <span />
          </div>
        ) : null}

        {message.blocks.map((block, index) => {
          if (block.type === 'text') {
            return <Markdown key={`text-${index}`}>{block.text}</Markdown>
          }
          if (block.type === 'thinking') {
            return (
              <details className="thinking" key={`thinking-${index}`}>
                <summary>
                  <Sparkles size={13} />
                  Réflexion
                </summary>
                <div className="thinking-body">{block.text}</div>
              </details>
            )
          }
          const tool = tools[block.id]
          if (!tool) {
            return (
              <div className="tool-row tool-running" key={`tool-${block.id}`}>
                <div className="tool-summary">
                  <span className="tool-label">{block.name}</span>
                </div>
              </div>
            )
          }
          return <ToolRow tool={tool} key={`tool-${block.id}`} />
        })}

        {message.streaming && !isEmpty ? <span className="stream-caret" /> : null}
      </div>

      {text.trim() && !message.streaming ? (
        <div className="message-actions">
          <button className="icon-button small" onClick={() => void copy()} aria-label="Copier">
            {copied ? <Check size={13} /> : <Copy size={13} />}
          </button>
        </div>
      ) : null}
    </article>
  )
}

function UserAttachmentIcon({ kind }: { kind: AttachmentInfo['kind'] }): JSX.Element {
  if (kind === 'image') return <FileImage size={13} />
  if (kind === 'video') return <FileVideo size={13} />
  if (kind === 'audio') return <FileAudio size={13} />
  if (kind === 'document') return <FileText size={13} />
  return <File size={13} />
}

export function UserMessage({ message }: { message: ChatMessage }): JSX.Element {
  const raw = message.blocks
    .filter((block) => block.type === 'text')
    .map((block) => (block.type === 'text' ? block.text : ''))
    .join('\n\n')
  const { text, files } = splitMessageAttachments(raw)

  return (
    <article className="message message-user">
      <div className="user-bubble">
        {text ? <div className="user-text">{text}</div> : null}
        {files.length > 0 ? (
          <div className="user-attachments">
            {files.map((file) => {
              const name = baseName(file)
              return (
                <span className="user-attachment" key={file} title={file}>
                  <UserAttachmentIcon kind={kindFromName(name)} />
                  <span>{name}</span>
                </span>
              )
            })}
          </div>
        ) : null}
      </div>
    </article>
  )
}
