/** Constantes et aide au découpage des pièces jointes, partagées main ↔ interface. */

export const ATTACHMENT_ROOT = '.im-harnex/attachments'

/** En-tête ajouté au message envoyé à Claude pour lister les fichiers joints. */
export const ATTACHMENT_MARKER = 'Fichiers joints (dossier de travail) :'

/** Retire le bloc de pièces jointes d'un message (titres, aperçus…). */
export function stripAttachmentBlock(text: string): string {
  const index = text.lastIndexOf(ATTACHMENT_MARKER)
  if (index < 0) return text
  return text.slice(0, index)
}
