import type { JSX } from 'react'
import type { AppConfig, AuthState, PermissionMode, ThemePreference } from '@shared/types'
import {
  Check,
  ExternalLink,
  FileText,
  LogOut,
  Map,
  Monitor,
  Moon,
  Pencil,
  Shield,
  ShieldOff,
  Sun,
  UserRound
} from 'lucide-react'
import { Modal } from './Modal'
import { Mark } from './Logo'

interface SettingsModalProps {
  config: AppConfig
  auth: AuthState
  version: string
  onClose: () => void
  onLogin: () => void
  onLogout: () => void
  onTheme: (theme: ThemePreference) => void
  onPermissionMode: (mode: PermissionMode) => void
  onOpenLogs: () => void
}

const THEMES: Array<{ value: ThemePreference; label: string; icon: JSX.Element }> = [
  { value: 'system', label: 'Système', icon: <Monitor size={15} /> },
  { value: 'light', label: 'Clair', icon: <Sun size={15} /> },
  { value: 'dark', label: 'Sombre', icon: <Moon size={15} /> }
]

const MODES: Array<{
  value: PermissionMode
  label: string
  description: string
  icon: JSX.Element
  danger?: boolean
}> = [
  {
    value: 'default',
    label: 'Demander avant d’agir',
    description: 'Claude vous montre chaque modification ou commande avant de l’exécuter.',
    icon: <Shield size={16} />
  },
  {
    value: 'acceptEdits',
    label: 'Accepter les modifications de fichiers',
    description: 'Les créations et modifications de fichiers sont appliquées directement. Les commandes restent soumises à votre accord.',
    icon: <Pencil size={16} />
  },
  {
    value: 'plan',
    label: 'Planifier seulement',
    description: 'Claude réfléchit et décrit son plan, sans modifier de fichier.',
    icon: <Map size={16} />
  },
  {
    value: 'bypassPermissions',
    label: 'Tout autoriser',
    description: 'Aucune confirmation. À réserver aux dossiers sans risque.',
    icon: <ShieldOff size={16} />,
    danger: true
  }
]

export function SettingsModal({
  config,
  auth,
  version,
  onClose,
  onLogin,
  onLogout,
  onTheme,
  onPermissionMode,
  onOpenLogs
}: SettingsModalProps): JSX.Element {
  return (
    <Modal
      title="Réglages"
      subtitle="Personnalisez Im Harnex en quelques clics."
      onClose={onClose}
      width={640}
    >
      <div className="settings">
        <section className="settings-section">
          <h3>Compte</h3>
          <div className={`settings-account${auth.loggedIn ? ' is-connected' : ''}`}>
            <span className="settings-account-icon">
              {auth.loggedIn ? <Mark size={26} /> : <UserRound size={20} />}
            </span>
            <div className="settings-account-text">
              <strong>{auth.loggedIn ? 'Connexion active' : 'Aucune connexion'}</strong>
              <span>
                {auth.loggedIn
                  ? auth.detail ?? 'Clé API'
                  : 'Ajoutez une clé API Anthropic ou celle d’un fournisseur compatible.'}
              </span>
            </div>
            {auth.loggedIn ? (
              <div className="settings-account-actions">
                <button className="btn btn-ghost btn-sm" onClick={onLogin}>
                  Changer de clé
                </button>
                <button className="btn btn-ghost btn-sm" onClick={onLogout}>
                  <LogOut size={14} />
                  Se déconnecter
                </button>
              </div>
            ) : (
              <button className="btn btn-primary btn-sm" onClick={onLogin}>
                Se connecter
              </button>
            )}
          </div>

          {auth.error && !auth.loggedIn ? (
            <p className="settings-error">{auth.error}</p>
          ) : null}
        </section>

        <section className="settings-section">
          <h3>Apparence</h3>
          <div className="segmented">
            {THEMES.map((theme) => (
              <button
                key={theme.value}
                className={`segment${config.theme === theme.value ? ' is-active' : ''}`}
                onClick={() => onTheme(theme.value)}
              >
                {theme.icon}
                {theme.label}
                {config.theme === theme.value ? <Check size={13} /> : null}
              </button>
            ))}
          </div>
        </section>

        <section className="settings-section">
          <h3>Autorisations par défaut</h3>
          <div className="mode-list">
            {MODES.map((mode) => (
              <button
                key={mode.value}
                className={`mode-option${config.permissionMode === mode.value ? ' is-active' : ''}${mode.danger ? ' is-danger' : ''}`}
                onClick={() => onPermissionMode(mode.value)}
                role="radio"
                aria-checked={config.permissionMode === mode.value}
              >
                <span className="mode-icon">{mode.icon}</span>
                <span className="mode-text">
                  <strong>{mode.label}</strong>
                  <small>{mode.description}</small>
                </span>
                <span className="radio-dot">
                  {config.permissionMode === mode.value ? <span /> : null}
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="settings-section">
          <h3>Application</h3>
          <div className="settings-row">
            <div>
              <strong>Im Harnex {version}</strong>
              <span>Interface graphique pour Claude Code</span>
            </div>
            <button className="btn btn-ghost btn-sm" onClick={onOpenLogs}>
              <FileText size={14} />
              Ouvrir les journaux
            </button>
          </div>
          <p className="settings-footnote">
            Im Harnex est une interface indépendante. Le moteur est Claude Code, édité par
            Anthropic.
            <button
              className="link-inline"
              onClick={() => void window.atelier.openExternal('https://code.claude.com/docs')}
            >
              En savoir plus <ExternalLink size={11} />
            </button>
          </p>
        </section>
      </div>
    </Modal>
  )
}
