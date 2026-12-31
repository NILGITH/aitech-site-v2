export const LETTER_BUCKET = 'courriers-pj'
export type LetterFile = { path: string; name: string; size?: number }
export const LETTER_FILES_MAX = 10
/** Taille maximale d'un fichier (Mo) et du total joint à l'e-mail. */
export const LETTER_FILE_MB = 8
export const LETTER_TOTAL_MB = 20
/** Liste JSON {path, name} limitée au dossier des courriers. */
export function parseLetterFiles(raw: unknown): LetterFile[] {
  try {
    const v = typeof raw === 'string' ? JSON.parse(raw || '[]') : raw
    if (!Array.isArray(v)) return []
    return v.filter((x): x is LetterFile => !!x && typeof x.path === 'string' && typeof x.name === 'string' && /^lettres\/[A-Za-z0-9._\/-]{1,200}$/.test(x.path) && !x.path.includes('..')).slice(0, LETTER_FILES_MAX)
      .map((x) => ({ path: x.path, name: x.name.slice(0, 120), size: typeof x.size === 'number' ? x.size : undefined }))
  } catch { return [] }
}
