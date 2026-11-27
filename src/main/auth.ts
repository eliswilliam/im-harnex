import type { AuthState } from '@shared/types'
import { getClaudeExecutable } from './claude-path'
import { configStore } from './config'
import { runProcess } from './exec'

let last: AuthState = {
  loggedIn: false,
  method: 'none',
  detail: null,
  error: null,
  checkedAt: 0
}

const listeners = new Set<(auth: AuthState) => void>()

export function getAuthState(): AuthState {
  return last
}

export function onAuthChanged(listener: (auth: AuthState) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function publish(auth: AuthState): AuthState {
  last = auth
  for (const listener of listeners) listener(auth)
  return auth
}

export async function checkAuth(): Promise<AuthState> {
  const apiKey = configStore.getApiKey()
  if (apiKey) {
    return publish({
      loggedIn: true,
      method: 'apiKey',
      detail: 'Clé API',
      error: null,
      checkedAt: Date.now()
    })
  }

  const exe = getClaudeExecutable()
  const result = await runProcess(exe, ['auth', 'status', '--json'], {
    timeoutMs: 45_000,
    env: cleanEnv()
  })

  let parsed: Record<string, unknown> | null = null
  const candidate = result.stdout.trim()
  if (candidate) {
    try {
      parsed = JSON.parse(candidate)
    } catch {
      const start = candidate.indexOf('{')
      const end = candidate.lastIndexOf('}')
      if (start >= 0 && end > start) {
        try {
          parsed = JSON.parse(candidate.slice(start, end + 1))
        } catch {
          parsed = null
        }
      }
    }
  }

  if (parsed && parsed.loggedIn === true) {
    const method = parsed.authMethod === 'api_key' ? 'apiKey' : 'oauth'
    return publish({
      loggedIn: true,
      method,
      detail:
        method === 'apiKey'
          ? 'Clé API Anthropic'
          : parsed.apiProvider === 'firstParty'
            ? 'Compte Claude'
            : String(parsed.apiProvider ?? 'Compte Claude'),
      error: null,
      checkedAt: Date.now()
    })
  }

  const errorText =
    result.error ??
    (result.stderr.trim() ? result.stderr.trim().split('\n').slice(-3).join(' ') : null)

  return publish({
    loggedIn: false,
    method: 'none',
    detail: null,
    error: result.timedOut ? 'Le moteur Claude Code ne répond pas.' : errorText,
    checkedAt: Date.now()
  })
}

function cleanEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  delete env.ANTHROPIC_API_KEY
  return env
}

export async function logout(): Promise<AuthState> {
  const exe = getClaudeExecutable()
  await runProcess(exe, ['auth', 'logout'], { timeoutMs: 30_000, env: cleanEnv() })
  configStore.setApiKey(null)
  return checkAuth()
}
