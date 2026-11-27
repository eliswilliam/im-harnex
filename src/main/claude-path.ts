import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { log } from './logger'

let cached: string | null = null

/**
 * Chemin du binaire natif de Claude Code.
 * - En production : resources/claude/claude.exe (copié par l'installateur).
 * - En développement : le paquet npm de la plateforme.
 */
export function getClaudeExecutable(): string {
  if (cached) return cached

  const candidates: string[] = []

  if (app.isPackaged) {
    candidates.push(path.join(process.resourcesPath, 'claude', 'claude.exe'))
  }

  candidates.push(
    path.join(
      app.getAppPath(),
      'node_modules',
      '@anthropic-ai',
      'claude-agent-sdk-win32-x64',
      'claude.exe'
    )
  )

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      cached = candidate
      return candidate
    }
  }

  const fallback = candidates[0]
  log('Moteur Claude introuvable. Chemins testés :', candidates)
  return fallback
}

export interface EngineCheck {
  ok: boolean
  error: string | null
}

export function checkEngine(): EngineCheck {
  const exe = getClaudeExecutable()
  if (!fs.existsSync(exe)) {
    return {
      ok: false,
      error: `Le moteur Claude Code est introuvable (${exe}). Réinstallez Im Harnex.`
    }
  }
  try {
    const stat = fs.statSync(exe)
    if (stat.size < 1_000_000) {
      return { ok: false, error: `Le moteur Claude Code semble incomplet (${exe}).` }
    }
  } catch (err) {
    return { ok: false, error: `Impossible de lire le moteur Claude Code : ${String(err)}` }
  }
  return { ok: true, error: null }
}
