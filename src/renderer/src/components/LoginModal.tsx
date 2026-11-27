import { useState, type JSX } from 'react'
import type { AppConfig, AuthState } from '@shared/types'
import { DEFAULT_API_BASE_URL, DEFAULT_API_MODEL } from '@shared/defaults'
import { AlertCircle, KeyRound } from 'lucide-react'
import { Modal } from './Modal'
import { Mark } from './Logo'

interface LoginModalProps {
  config: AppConfig
  auth: AuthState
  onClose: () => void
  onDone: () => void
}

function cleanError(err: unknown): string {
  return String(err)
    .replace(/^Error invoking remote method '[^']+':\s*/, '')
    .replace(/^Error:\s*/, '')
}

export function LoginModal({ config, auth, onClose, onDone }: LoginModalProps): JSX.Element {
  const [apiKey, setApiKey] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async (): Promise<void> => {
    const key = apiKey.trim()

    if (!key) {
      if (config.hasApiKey) {
        onDone()
        return
      }
      setError('Collez votre clé API.')
      return
    }

    // Fournisseur choisi automatiquement : une clé Anthropic (sk-ant-…) reste
    // chez Anthropic, toute autre clé passe par DeepSeek. Le code ajuste
    // adresse et modèle tout seul ; rien à saisir dans l’interface.
    const options = key.startsWith('sk-ant-')
      ? { baseUrl: null, model: null }
      : { baseUrl: DEFAULT_API_BASE_URL, model: DEFAULT_API_MODEL }

    setSaving(true)
    setError(null)
    try {
      const result = await window.atelier.setApiKey(key, options)
      if (result.loggedIn) onDone()
      else setError(result.error ?? 'Cette clé API n’a pas pu être enregistrée.')
    } catch (err) {
      setError(cleanError(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title="Se connecter"
      subtitle="Im Harnex utilise une clé API Anthropic ou celle d’un fournisseur compatible."
      onClose={onClose}
      width={520}
    >
      <div className="login">
        <div className="login-hero">
          <Mark size={40} />
        </div>

        <div className="login-key">
          <h3>Clé API</h3>
          <p>
            La clé est stockée de façon chiffrée sur cet ordinateur. Elle sert uniquement à faire
            fonctionner Claude Code depuis Im Harnex.
          </p>
          {auth.loggedIn ? (
            <p className="login-current">Connexion actuelle : {auth.detail ?? 'Clé API'}</p>
          ) : null}

          <div className="login-form">
            <label className="login-field">
              <span>{config.hasApiKey ? 'Clé API (facultatif)' : 'Clé API'}</span>
              <input
                type="password"
                className="text-input"
                placeholder={config.hasApiKey ? 'Laisser vide pour conserver la clé actuelle' : 'sk-ant-… ou clé du fournisseur'}
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void save()
                }}
                autoFocus
                autoComplete="off"
              />
              {config.hasApiKey ? (
                <small>Une clé est déjà enregistrée. Laissez ce champ vide pour la conserver.</small>
              ) : null}
            </label>
          </div>

          {error ? (
            <p className="login-error">
              <AlertCircle size={14} />
              <span>{error}</span>
            </p>
          ) : null}

          <button
            className="btn btn-primary login-submit"
            onClick={() => void save()}
            disabled={(!apiKey.trim() && !config.hasApiKey) || saving}
          >
            <KeyRound size={15} />
            {saving ? 'Enregistrement…' : 'Se connecter'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
