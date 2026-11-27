import { structuredPatch } from 'diff'
import fs from 'node:fs'
import path from 'node:path'
import type { DiffHunk, FileDiff } from '@shared/types'
import { log } from './logger'

const MAX_FILE_BYTES = 4 * 1024 * 1024
const MAX_HUNKS = 24
const MAX_LINES_PER_HUNK = 500

function resolvePath(cwd: string, value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null
  return path.isAbsolute(value) ? value : path.resolve(cwd, value)
}

function readFileSafe(filePath: string): string | null {
  try {
    const stat = fs.statSync(filePath)
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return null
    return fs.readFileSync(filePath, 'utf8')
  } catch {
    return null
  }
}

function toFileDiff(filePath: string, before: string, after: string, isNew: boolean): FileDiff {
  let added = 0
  let removed = 0
  const hunks: DiffHunk[] = []
  try {
    const patch = structuredPatch(filePath, filePath, before, after, '', '', { context: 3 })
    for (const hunk of patch.hunks.slice(0, MAX_HUNKS)) {
      const lines = hunk.lines.slice(0, MAX_LINES_PER_HUNK).map((line) => {
        const marker = line[0]
        const text = line.slice(1)
        if (marker === '+') {
          added += 1
          return { type: 'add' as const, text }
        }
        if (marker === '-') {
          removed += 1
          return { type: 'del' as const, text }
        }
        if (marker === '\\') return { type: 'meta' as const, text }
        return { type: 'ctx' as const, text }
      })
      hunks.push({
        header: `@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@`,
        lines
      })
    }
    if (patch.hunks.length > MAX_HUNKS) {
      hunks.push({
        header: '',
        lines: [{ type: 'meta', text: `… ${patch.hunks.length - MAX_HUNKS} sections supplémentaires` }]
      })
    }
  } catch (err) {
    log('Diff impossible', filePath, err)
  }
  return { path: filePath, isNew, added, removed, hunks }
}

function diffForEdit(cwd: string, input: Record<string, unknown>): FileDiff[] {
  const filePath = resolvePath(cwd, input.file_path)
  if (!filePath) return []
  const before = readFileSafe(filePath)
  const oldString = typeof input.old_string === 'string' ? input.old_string : ''
  const newString = typeof input.new_string === 'string' ? input.new_string : ''
  if (before === null) {
    return [toFileDiff(filePath, '', newString, true)]
  }
  let after = before
  const index = oldString ? before.indexOf(oldString) : -1
  if (index >= 0) {
    after = before.slice(0, index) + newString + before.slice(index + oldString.length)
  } else {
    // Le contenu exact n'est pas retrouvé (fichier modifié entre-temps) :
    // on montre tout de même l'intention du changement.
    return [toFileDiff(filePath, oldString, newString, false)]
  }
  return [toFileDiff(filePath, before, after, false)]
}

function diffForWrite(cwd: string, input: Record<string, unknown>): FileDiff[] {
  const filePath = resolvePath(cwd, input.file_path)
  if (!filePath) return []
  const before = readFileSafe(filePath)
  const after = typeof input.content === 'string' ? input.content : ''
  return [toFileDiff(filePath, before ?? '', after, before === null)]
}

function diffForMultiEdit(cwd: string, input: Record<string, unknown>): FileDiff[] {
  const filePath = resolvePath(cwd, input.file_path)
  if (!filePath) return []
  const before = readFileSafe(filePath)
  if (before === null) return []
  let after = before
  const edits = Array.isArray(input.edits) ? input.edits : []
  for (const raw of edits) {
    if (!raw || typeof raw !== 'object') continue
    const edit = raw as Record<string, unknown>
    const oldString = typeof edit.old_string === 'string' ? edit.old_string : ''
    const newString = typeof edit.new_string === 'string' ? edit.new_string : ''
    if (!oldString) continue
    const index = after.indexOf(oldString)
    if (index < 0) continue
    after = after.slice(0, index) + newString + after.slice(index + oldString.length)
  }
  return [toFileDiff(filePath, before, after, false)]
}

export function buildDiffs(
  toolName: string,
  input: Record<string, unknown>,
  cwd: string
): FileDiff[] {
  try {
    if (toolName === 'Edit') return diffForEdit(cwd, input)
    if (toolName === 'Write') return diffForWrite(cwd, input)
    if (toolName === 'MultiEdit') return diffForMultiEdit(cwd, input)
  } catch (err) {
    log('Erreur de calcul du diff', toolName, err)
  }
  return []
}

export function relativePath(cwd: string, filePath: string): string {
  try {
    const relative = path.relative(cwd, filePath)
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return filePath
    return relative
  } catch {
    return filePath
  }
}

export function describeTool(
  toolName: string,
  input: Record<string, unknown>,
  cwd: string
): { title: string; detail: string | null } {
  const filePath = resolvePath(cwd, input.file_path ?? input.notebook_path)
  const shownPath = filePath ? relativePath(cwd, filePath) : null

  switch (toolName) {
    case 'Bash':
      return {
        title: 'Exécuter une commande',
        detail: typeof input.command === 'string' ? input.command : null
      }
    case 'Edit':
      return { title: 'Modifier un fichier', detail: shownPath }
    case 'MultiEdit':
      return { title: 'Modifier un fichier', detail: shownPath }
    case 'Write':
      return {
        title:
          filePath && readFileSafe(filePath) === null ? 'Créer un fichier' : 'Remplacer un fichier',
        detail: shownPath
      }
    case 'NotebookEdit':
      return { title: 'Modifier un notebook', detail: shownPath }
    case 'Read':
      return { title: 'Lire un fichier', detail: shownPath }
    case 'Glob':
      return {
        title: 'Rechercher des fichiers',
        detail: [input.pattern, input.path].filter((v) => typeof v === 'string').join(' — ') || null
      }
    case 'Grep':
      return {
        title: 'Rechercher dans les fichiers',
        detail: typeof input.pattern === 'string' ? input.pattern : null
      }
    case 'WebFetch':
      return {
        title: 'Consulter une page web',
        detail: typeof input.url === 'string' ? input.url : null
      }
    case 'WebSearch':
      return {
        title: 'Rechercher sur le web',
        detail: typeof input.query === 'string' ? input.query : null
      }
    case 'Agent':
    case 'Task':
      return {
        title: 'Lancer un sous-agent',
        detail: typeof input.description === 'string' ? input.description : null
      }
    case 'TodoWrite':
      return { title: 'Mettre à jour la liste de tâches', detail: null }
    default:
      return {
        title: /\bmcp__/.test(toolName) ? 'Utiliser un outil externe' : `Utiliser ${toolName}`,
        detail: null
      }
  }
}
