import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'

const MAX_LOG_BYTES = 4 * 1024 * 1024

function logFile(): string {
  return path.join(app.getPath('userData'), 'logs', 'main.log')
}

let ready = false

function ensureDir(): void {
  if (ready) return
  fs.mkdirSync(path.dirname(logFile()), { recursive: true })
  ready = true
}

function rotateIfNeeded(): void {
  try {
    const stat = fs.statSync(logFile())
    if (stat.size > MAX_LOG_BYTES) {
      fs.renameSync(logFile(), logFile().replace(/\.log$/, '.old.log'))
    }
  } catch {
    /* fichier absent : rien à faire */
  }
}

export function log(...parts: unknown[]): void {
  ensureDir()
  const line = `[${new Date().toISOString()}] ${parts
    .map((p) => (typeof p === 'string' ? p : safeStringify(p)))
    .join(' ')}\n`
  try {
    rotateIfNeeded()
    fs.appendFileSync(logFile(), line, 'utf8')
  } catch {
    /* ne jamais faire planter l'application pour un log */
  }
  if (!app.isPackaged) process.stdout.write(line)
}

function safeStringify(value: unknown): string {
  if (value instanceof Error) return `${value.name}: ${value.message}\n${value.stack ?? ''}`
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

export function getLogPath(): string {
  return logFile()
}

export function readLogTail(maxChars = 200_000): string {
  try {
    const content = fs.readFileSync(logFile(), 'utf8')
    return content.length > maxChars ? content.slice(-maxChars) : content
  } catch {
    return ''
  }
}
