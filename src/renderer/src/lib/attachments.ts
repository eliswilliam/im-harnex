import type { AttachmentCopy, AttachmentInfo } from '@shared/types'
import { ATTACHMENT_MARKER, ATTACHMENT_ROOT } from '@shared/attachments'

export { ATTACHMENT_MARKER, ATTACHMENT_ROOT }

const RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i

const KINDS: Record<string, AttachmentInfo['kind']> = {
  jpg: 'image',
  jpeg: 'image',
  png: 'image',
  gif: 'image',
  webp: 'image',
  bmp: 'image',
  svg: 'image',
  heic: 'image',
  avif: 'image',
  tif: 'image',
  tiff: 'image',
  mp4: 'video',
  mov: 'video',
  mkv: 'video',
  avi: 'video',
  webm: 'video',
  m4v: 'video',
  mpg: 'video',
  mpeg: 'video',
  mp3: 'audio',
  wav: 'audio',
  ogg: 'audio',
  m4a: 'audio',
  flac: 'audio',
  aac: 'audio',
  pdf: 'document',
  doc: 'document',
  docx: 'document',
  xls: 'document',
  xlsx: 'document',
  ppt: 'document',
  pptx: 'document',
  txt: 'document',
  md: 'document',
  csv: 'document',
  json: 'document',
  rtf: 'document',
  odt: 'document',
  ods: 'document'
}

export function kindFromName(name: string): AttachmentInfo['kind'] {
  const dot = name.lastIndexOf('.')
  if (dot < 0) return 'other'
  return KINDS[name.slice(dot + 1).toLowerCase()] ?? 'other'
}

export function baseName(filePath: string): string {
  const parts = filePath.replace(/\\/g, '/').split('/')
  return parts[parts.length - 1] || filePath
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 o'
  if (bytes < 1024) return `${bytes} o`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} Go`
}

/** Nom de fichier utilisable sur Windows, sans séparateur ni caractère réservé. */
export function sanitizeFileName(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/^\.+/, '')
    .trim()
  if (!cleaned) return 'fichier'
  const stem = cleaned.split('.')[0]
  return RESERVED_NAMES.test(stem) ? `_${cleaned}` : cleaned
}

function withSuffix(name: string, suffix: number): string {
  const dot = name.lastIndexOf('.')
  if (dot <= 0) return `${name}-${suffix}`
  return `${name.slice(0, dot)}-${suffix}${name.slice(dot)}`
}

/**
 * Construit le bloc ajouté au message et les copies à effectuer dans le dossier
 * de travail. Le dossier de la conversation et celui du message évitent tout
 * conflit de noms entre deux envois.
 */
export function buildAttachments(
  conversationId: string,
  messageId: string,
  attachments: AttachmentInfo[]
): { section: string; copies: AttachmentCopy[] } {
  const used = new Map<string, number>()
  const copies: AttachmentCopy[] = []
  const lines: string[] = []

  for (const attachment of attachments) {
    let name = sanitizeFileName(attachment.name)
    const key = name.toLowerCase()
    const count = used.get(key) ?? 0
    used.set(key, count + 1)
    if (count > 0) name = withSuffix(name, count + 1)

    const dest = `${ATTACHMENT_ROOT}/${conversationId}/${messageId}/${name}`
    copies.push({ source: attachment.path, dest })
    lines.push(`- ${dest}`)
  }

  return { section: `${ATTACHMENT_MARKER}\n${lines.join('\n')}`, copies }
}

/** Sépare un message utilisateur du bloc « fichiers joints » qu'il contient. */
export function splitMessageAttachments(text: string): { text: string; files: string[] } {
  const index = text.lastIndexOf(ATTACHMENT_MARKER)
  if (index < 0) return { text, files: [] }

  const files = text
    .slice(index + ATTACHMENT_MARKER.length)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('- '))
    .map((line) => line.slice(2).trim())
    .filter(Boolean)

  if (files.length === 0) return { text, files: [] }
  return { text: text.slice(0, index).replace(/\s+$/, ''), files }
}
