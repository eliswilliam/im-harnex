/** Fournisseur prérempli : endpoint Anthropic de DeepSeek. */
export const DEFAULT_API_BASE_URL = 'https://api.deepseek.com/anthropic'
export const DEFAULT_API_MODEL = 'deepseek-flash'

/**
 * Nettoie l'adresse d'API telle qu'elle a été saisie ou collée : espaces,
 * guillemets autour de l'adresse, barre oblique finale et suffixe `/v1`
 * (Claude Code ajoute lui-même `/v1/messages`).
 */
export function cleanBaseUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  let value = raw.trim()
  if (!value) return null
  value = value.replace(/^["'“”‘’\s]+|["'“”‘’\s]+$/g, '')
  value = value.replace(/\/+$/, '')
  value = value.replace(/\/v1$/i, '')
  value = value.replace(/\/+$/, '')
  return value || null
}
