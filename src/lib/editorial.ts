/**
 * Lecture d'un calendrier éditorial quelconque (aucun modèle imposé).
 * Un tableau (Excel, CSV) est lu directement quand ses colonnes sont reconnues ; sinon, ou pour un PDF, un Word ou une image, l'IA extrait les publications.
 */
export type EditorialPost = {
  day: string; time: string | null; page: string; networks: string; format: string | null; pillar: string | null
  theme: string; hook: string | null; copy: string | null; cta: string | null; visual: string | null; hashtags: string | null; kpi: string | null
}

const strip = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const clean = (v: unknown) => (v == null ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v)).replace(/\s+/g, ' ').trim()

const COLUMNS: Record<keyof EditorialPost, string[]> = {
  day: ['date', 'jour', 'day', 'date de publication', 'date publication'],
  time: ['heure', 'horaire', 'time', 'creneau'],
  page: ['page', 'entreprise', 'compte', 'marque', 'client', 'societe'],
  networks: ['reseau', 'reseaux', 'canal', 'canaux', 'plateforme', 'support', 'network'],
  format: ['format', 'type de contenu', 'type'],
  pillar: ['pilier', 'rubrique', 'categorie', 'axe', 'ligne editoriale'],
  theme: ['theme', 'sujet', 'titre', 'thematique', 'idee', 'publication', 'contenu cle'],
  hook: ['accroche', 'hook'],
  copy: ['contenu', 'texte', 'legende', 'message', 'copy', 'description', 'redaction'],
  cta: ['cta', 'appel a l action', 'call to action'],
  visual: ['visuel', 'brief visuel', 'image', 'creatif'],
  hashtags: ['hashtags', 'hashtag', 'mots cles'],
  kpi: ['kpi', 'objectif', 'indicateur', 'resultat attendu'],
}

/** Date lue dans un fichier : 2027-01-05, 05/01/2027, 5/1, « 5 janvier 2027 », numéro de série Excel. Renvoie '' si illisible. */
export function toDay(v: unknown, year: number): string {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10)
  if (typeof v === 'number' && v > 30000 && v < 80000) return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10)
  const s = clean(v)
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (m) return ok(+m[1], +m[2], +m[3])
  m = s.match(/(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?/)
  if (m) return ok(m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : year, +m[2], +m[1])
  const MOIS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre']
  m = strip(s).match(/(\d{1,2})\s*(?:er)?\s+([a-z]+)(?:\s+(\d{4}))?/)
  if (m) { const mi = MOIS.indexOf(m[2]); if (mi >= 0) return ok(m[3] ? +m[3] : year, mi + 1, +m[1]) }
  return ''
}
function ok(y: number, mo: number, d: number): string {
  const t = new Date(Date.UTC(y, mo - 1, d))
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : ''
}
export const toTime = (v: unknown): string | null => {
  if (typeof v === 'number' && v >= 0 && v < 1) { const mins = Math.round(v * 1440); return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}` }
  const m = clean(v).match(/(\d{1,2})\s*[h:]\s*(\d{2})?/i)
  return m ? `${String(Math.min(23, +m[1])).padStart(2, '0')}:${(m[2] ?? '00')}` : null
}

/** Lit un tableau dont la première ligne utile contient les titres. Renvoie null si les colonnes date et sujet ne sont pas reconnues. */
export function readTable(rows: unknown[][], year: number, defaultPage: string): EditorialPost[] | null {
  const hi = rows.findIndex((r) => r.filter((c) => clean(c)).length >= 3)
  if (hi < 0) return null
  const head = rows[hi].map((h) => strip(clean(h)))
  const idx = {} as Record<keyof EditorialPost, number>
  const used = new Set<number>()
  for (const k of Object.keys(COLUMNS) as (keyof EditorialPost)[]) {
    let i = head.findIndex((h, n) => !used.has(n) && COLUMNS[k].includes(h))
    if (i < 0) i = head.findIndex((h, n) => !used.has(n) && h && COLUMNS[k].some((c) => h.includes(c) && c.length > 3))
    idx[k] = i; if (i >= 0) used.add(i)
  }
  if (idx.day < 0 || (idx.theme < 0 && idx.copy < 0 && idx.hook < 0)) return null
  const out: EditorialPost[] = []
  for (const r of rows.slice(hi + 1)) {
    const get = (k: keyof EditorialPost) => (idx[k] >= 0 ? clean(r[idx[k]]) : '')
    const day = idx.day >= 0 ? toDay(r[idx.day], year) : ''
    const theme = get('theme') || get('hook') || get('copy').slice(0, 90)
    if (!day || !theme) continue
    out.push({
      day, time: idx.time >= 0 ? toTime(r[idx.time]) : null, page: get('page') || defaultPage, networks: get('networks') || 'Facebook',
      format: get('format') || null, pillar: get('pillar') || null, theme: theme.slice(0, 200), hook: get('hook') || null, copy: get('copy') || null,
      cta: get('cta') || null, visual: get('visual') || null, hashtags: get('hashtags') || null, kpi: get('kpi') || null,
    })
  }
  return out.length ? out : null
}

/** Valide et normalise les publications renvoyées par l'IA. */
export function cleanAiPosts(raw: unknown, year: number, defaultPage: string): EditorialPost[] {
  if (!Array.isArray(raw)) return []
  const out: EditorialPost[] = []
  for (const r of raw as Record<string, unknown>[]) {
    if (!r || typeof r !== 'object') continue
    const day = toDay(r.day ?? r.date, year)
    const hook = clean(r.hook), copy = clean(r.copy ?? r.content)
    const theme = clean(r.theme ?? r.title) || hook || copy.slice(0, 90)
    if (!day || !theme) continue
    const n = (v: unknown) => clean(v) || null
    out.push({
      day, time: toTime(r.time), page: clean(r.page ?? r.company) || defaultPage, networks: clean(r.networks ?? r.network) || 'Facebook',
      format: n(r.format), pillar: n(r.pillar), theme: theme.slice(0, 200), hook: hook || null, copy: copy || null, cta: n(r.cta), visual: n(r.visual), hashtags: n(r.hashtags), kpi: n(r.kpi),
    })
  }
  return out
}

/** Découpe un long texte en blocs de lignes entières, pour ne pas dépasser la taille de réponse de l'IA. */
export function chunkText(text: string, size = 9000): string[] {
  const out: string[] = []; let cur = ''
  for (const line of text.split('\n')) {
    if (cur.length + line.length > size && cur) { out.push(cur); cur = '' }
    cur += line + '\n'
  }
  if (cur.trim()) out.push(cur)
  return out
}
