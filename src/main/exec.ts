import { spawn } from 'node:child_process'

export interface RunResult {
  code: number | null
  stdout: string
  stderr: string
  timedOut: boolean
  error: string | null
}

export interface RunOptions {
  timeoutMs?: number
  env?: NodeJS.ProcessEnv
  maxOutput?: number
}

/** Lance un exécutable sans fenêtre de console et capture sa sortie. */
export function runProcess(
  executable: string,
  args: string[],
  options: RunOptions = {}
): Promise<RunResult> {
  const timeoutMs = options.timeoutMs ?? 30_000
  const maxOutput = options.maxOutput ?? 2_000_000

  return new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    let settled = false
    let timedOut = false

    const child = spawn(executable, args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: options.env ?? process.env
    })

    const finish = (code: number | null, error: string | null): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ code, stdout, stderr, timedOut, error })
    }

    const timer = setTimeout(() => {
      timedOut = true
      try {
        child.kill()
      } catch {
        /* déjà terminé */
      }
      finish(null, `Délai dépassé (${Math.round(timeoutMs / 1000)} s)`)
    }, timeoutMs)

    child.stdout?.setEncoding('utf8')
    child.stderr?.setEncoding('utf8')
    child.stdout?.on('data', (chunk: string) => {
      if (stdout.length < maxOutput) stdout += chunk
    })
    child.stderr?.on('data', (chunk: string) => {
      if (stderr.length < maxOutput) stderr += chunk
    })
    child.on('error', (err) => finish(null, err.message))
    child.on('close', (code) => finish(code, null))
  })
}

/** Extrait la première URL http(s) trouvée dans un texte. */
export function extractUrl(text: string): string | null {
  const match = text.match(/https?:\/\/[^\s"'<>]+/)
  return match ? match[0].replace(/[),.;]+$/, '') : null
}
