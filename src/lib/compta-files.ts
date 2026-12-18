export const COMPTA_BUCKET = 'compta-pj'
export type ProofFile = { path: string; name: string }
/** Pièces justificatives : liste JSON {path, name}, limitée aux dossiers de la comptabilité. */
export function parseProofs(raw: unknown): ProofFile[] {
  try {
    const v = typeof raw === 'string' ? JSON.parse(raw || '[]') : raw
    if (!Array.isArray(v)) return []
    return v.filter((x): x is ProofFile => !!x && typeof x.path === 'string' && typeof x.name === 'string' && /^(depenses|encaissements)\/[A-Za-z0-9._\/-]{1,200}$/.test(x.path) && !x.path.includes('..')).map((x) => ({ path: x.path, name: x.name.slice(0, 120) })).slice(0, 8)
  } catch { return [] }
}
