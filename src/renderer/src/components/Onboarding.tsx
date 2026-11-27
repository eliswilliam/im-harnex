import type { JSX } from 'react'
import type { AuthState, Project } from '@shared/types'
import { ArrowRight, Check, FolderOpen, LogIn } from 'lucide-react'
import { Mark } from './Logo'
import { shortenPath } from '@/lib/utils'

interface OnboardingProps {
  auth: AuthState
  project: Project | null
  onLogin: () => void
  onPickProject: () => void
  onDone: () => void
}

export function Onboarding({
  auth,
  project,
  onLogin,
  onPickProject,
  onDone
}: OnboardingProps): JSX.Element {
  return (
    <div className="onboarding">
      <div className="onboarding-glow" aria-hidden="true" />
      <div className="onboarding-inner">
        <div className="onboarding-mark">
          <Mark size={56} />
        </div>
        <p className="onboarding-kicker">Bienvenue dans Im Harnex</p>
        <h1>
          Un assistant pour vos fichiers,
          <br />
          sans jamais ouvrir un terminal.
        </h1>
        <p className="onboarding-lead">
          Décrivez ce que vous voulez faire. Claude s’en occupe dans le dossier de votre choix — et
          vous validez chaque action.
        </p>

        <div className="onboarding-steps">
          <div className={`onboarding-step${auth.loggedIn ? ' is-done' : ''}`}>
            <span className="onboarding-step-icon">
              {auth.loggedIn ? <Check size={18} /> : <LogIn size={18} />}
            </span>
            <div className="onboarding-step-text">
              <strong>Configurer votre clé API</strong>
              <span>
                {auth.loggedIn
                  ? 'Votre clé API est enregistrée.'
                  : 'Clé API Anthropic ou fournisseur compatible.'}
              </span>
            </div>
            {auth.loggedIn ? (
              <span className="onboarding-done">Prêt</span>
            ) : (
              <button className="btn btn-primary btn-sm" onClick={onLogin}>
                Se connecter              </button>
            )}
          </div>

          <div className={`onboarding-step${project ? ' is-done' : ''}`}>
            <span className="onboarding-step-icon">
              {project ? <Check size={18} /> : <FolderOpen size={18} />}
            </span>
            <div className="onboarding-step-text">
              <strong>Choisir un dossier de travail</strong>
              <span>
                {project
                  ? shortenPath(project.path, 52)
                  : 'Documents, Bureau, un dossier de projet… Claude ne voit que ce dossier.'}
              </span>
            </div>
            <button className="btn btn-secondary btn-sm" onClick={onPickProject}>
              {project ? 'Changer' : 'Choisir'}
            </button>
          </div>
        </div>

        {auth.error && !auth.loggedIn ? (
          <p className="onboarding-error">{auth.error}</p>
        ) : null}

        <div className="onboarding-actions">
          <button
            className="btn btn-primary btn-lg"
            onClick={onDone}
            disabled={!auth.loggedIn}
          >
            Commencer
            <ArrowRight size={16} />
          </button>
          <button className="btn btn-ghost" onClick={onDone}>
            Configurer plus tard
          </button>
        </div>
      </div>
    </div>
  )
}
