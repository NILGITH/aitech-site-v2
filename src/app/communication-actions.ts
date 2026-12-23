'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { sessionClient } from '@/lib/supabase'
import { can, getAccess } from '@/lib/access'
import { readUpload, MAX_AI_FILE } from '@/lib/ai-files'
import { aiComplete, parseJson } from '@/lib/ai'
import { chunkText, cleanAiPosts, readTable, type EditorialPost } from '@/lib/editorial'
import { checkPassword } from '@/lib/confirm-password'

const BASE = '/admin/communication/calendrier'
const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
const back = (kind: 'ok' | 'err', msg: string, path = BASE): never => { refresh(); redirect(`${path}?${kind}=${encodeURIComponent(msg)}`) }
const refresh = () => { revalidatePath('/admin/communication', 'layout'); revalidatePath('/equipe/reseaux') }

async function need(perm: string) {
  const a = await getAccess()
  if (!a) redirect('/admin/login')
  if (!can(a, perm)) redirect('/admin?refus=communication')
  const db = await sessionClient()
  if (!db) redirect('/admin/login')
  return { a, db }
}

const SYSTEM = `Tu lis un calendrier éditorial de réseaux sociaux, quelle que soit sa présentation (tableau, liste, planning par semaine ou par mois, texte libre).
Renvoie UNIQUEMENT un tableau JSON, sans commentaire, où chaque élément est une publication :
{"date":"AAAA-MM-JJ","time":"HH:MM ou vide","page":"nom de l'entreprise ou de la page","networks":"réseaux (ex. Facebook, LinkedIn)","format":"","pillar":"","theme":"sujet court","hook":"","copy":"texte ou idée de contenu","cta":"","visual":"","hashtags":"","kpi":""}
Règles : une ligne par publication ; si une publication vise plusieurs réseaux, garde-les dans "networks" ; complète l'année avec l'année indiquée quand elle manque ; n'invente rien, laisse vide ce qui n'est pas dans le document ; ignore les titres, légendes et totaux.`

/** Lit un fichier de tableur (xlsx) ou CSV et renvoie les lignes. */
async function tableRows(file: File): Promise<unknown[][] | null> {
  const ext = file.name.toLowerCase().split('.').pop() ?? ''
  try {
    if (ext === 'xlsx') { const { readSheet } = await import('read-excel-file/node'); return (await readSheet(Buffer.from(await file.arrayBuffer()))) as unknown[][] }
    if (ext === 'csv' || ext === 'txt') {
      const text = await file.text()
      const sep = (text.split('\n')[0].match(/;/g)?.length ?? 0) > (text.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ','
      return text.split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split(new RegExp(`${sep}(?=(?:[^"]*"[^"]*")*[^"]*$)`)).map((c) => c.replace(/^"|"$/g, '').replace(/""/g, '"').trim()))
    }
  } catch { return null }
  return null
}

/**
 * Importe un calendrier éditorial, quel que soit son format, et génère le planning : une publication « Planifiée » par ligne.
 * Un tableau aux colonnes reconnues est lu directement ; sinon l'IA lit le document. Relancer l'import ne crée pas de doublon.
 */
export async function importEditorial(f: FormData) {
  const { a, db } = await need('communication.calendrier.importer')
  const file = f.get('file')
  if (!(file instanceof File) || file.size === 0) return back('err', 'Choisissez un fichier de calendrier.')
  if (file.size > MAX_AI_FILE) return back('err', 'Fichier trop lourd (3,8 Mo maximum).')
  const year = Math.min(2100, Math.max(2020, Number(str(f, 'year')) || new Date().getFullYear()))
  const defaultPage = str(f, 'page').slice(0, 120) || 'AITECH CI'

  let posts: EditorialPost[] | null = null, how = ''
  const rows = await tableRows(file)
  if (rows) { posts = readTable(rows, year, defaultPage); if (posts) how = 'lu directement' }
  if (!posts) {
    const up = await readUpload(f, 'file')
    if (!up.ok) return back('err', up.message)
    if (!up.doc) return back('err', 'Fichier illisible.')
    const docs = up.doc.kind === 'text' ? chunkText(up.doc.text).slice(0, 8).map((text) => ({ kind: 'text' as const, text })) : [up.doc]
    const all: EditorialPost[] = []
    for (const doc of docs) {
      const r = await aiComplete({ system: SYSTEM, messages: [{ role: 'user', content: `Année par défaut : ${year}. Page ou entreprise par défaut : ${defaultPage}. Extrais toutes les publications.` }], doc, maxTokens: 16000 })
      if (!r.ok) return back('err', r.message)
      all.push(...cleanAiPosts(parseJson<unknown[]>(r.text, 'array'), year, defaultPage))
    }
    posts = all; how = 'lu par l’IA'
  }
  if (!posts.length) return back('err', 'Aucune publication trouvée dans ce fichier. Vérifiez qu’il contient des dates et des sujets.')
  posts = posts.slice(0, 1500)

  const { data: accounts } = await db.from('social_accounts').select('id, name')
  const key = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '')
  const idOf = new Map((accounts ?? []).map((x) => [key(x.name as string), x.id as string]))
  const pages = [...new Set(posts.map((p) => p.page))]
  for (const name of pages) {
    if (idOf.has(key(name))) continue
    const nets = [...new Set(posts.filter((p) => p.page === name).flatMap((p) => p.networks.split(/[+,/&]|\bet\b/i).map((x) => x.trim()).filter(Boolean)))].slice(0, 8)
    const { data } = await db.from('social_accounts').insert({ name, own: false, networks: nets }).select('id').single()
    if (data) idOf.set(key(name), data.id as string)
  }
  const { data: imp } = await db.from('social_imports').insert({ file_name: file.name.slice(0, 120), posts_count: 0, pages, created_by: a.user_id }).select('id').single()
  const payload = posts.filter((p) => idOf.has(key(p.page))).map((p) => ({
    account_id: idOf.get(key(p.page))!, day: p.day, post_time: p.time, networks: p.networks, network: p.networks.split(/[ +,/(]/)[0] || 'Facebook', pillar: p.pillar, format: p.format, theme: p.theme,
    hook: p.hook, copy: p.copy, cta: p.cta, visual_brief: p.visual, hashtags: p.hashtags, kpi: p.kpi, status: 'planifie', import_id: imp?.id ?? null,
  }))
  let added = 0
  for (let i = 0; i < payload.length; i += 200) {
    const { data, error } = await db.from('social_posts').upsert(payload.slice(i, i + 200), { onConflict: 'account_id,day,theme', ignoreDuplicates: true }).select('id')
    if (error) return back('err', 'Le planning n’a pas pu être enregistré. Réessayez.')
    added += data?.length ?? 0
  }
  if (imp?.id) await db.from('social_imports').update({ posts_count: added }).eq('id', imp.id)
  const skipped = payload.length - added
  back('ok', `Planning généré (${how}) : ${added} publication${added > 1 ? 's' : ''} ajoutée${added > 1 ? 's' : ''}${skipped > 0 ? `, ${skipped} déjà présente${skipped > 1 ? 's' : ''} ignorée${skipped > 1 ? 's' : ''}` : ''}, ${pages.length} entreprise${pages.length > 1 ? 's' : ''}.`)
}

/** Supprime un import et les publications qu'il a créées qui ne sont pas encore publiées (mot de passe demandé). */
export async function deleteImport(f: FormData) {
  const { a, db } = await need('communication.calendrier.supprimer')
  const bad = await checkPassword(a, String(f.get('password') ?? ''))
  if (bad) return back('err', bad)
  const id = str(f, 'id')
  if (!/^[0-9a-f-]{36}$/.test(id)) return back('err', 'Import introuvable.')
  await db.from('social_posts').delete().eq('import_id', id).neq('status', 'publie')
  await db.from('social_imports').delete().eq('id', id)
  back('ok', 'Import supprimé, avec ses publications non publiées.')
}

/** Supprime une publication (mot de passe demandé). */
export async function deleteSocialPost(f: FormData) {
  const { a, db } = await need('communication.publications.supprimer')
  const path = '/admin/communication/publications'
  const bad = await checkPassword(a, String(f.get('password') ?? ''))
  if (bad) return back('err', bad, path)
  await db.from('social_posts').delete().eq('id', str(f, 'id'))
  back('ok', 'Publication supprimée.', path)
}

/** Modifie une entreprise suivie : nom, réseaux, contact, activation. */
export async function saveSocialAccount(f: FormData) {
  const { db } = await need('communication.entreprises.modifier')
  const path = '/admin/communication/entreprises'
  const name = str(f, 'name').slice(0, 120)
  if (!name) return back('err', 'Indiquez le nom de l’entreprise.', path)
  const { error } = await db.from('social_accounts').update({
    name, networks: str(f, 'networks').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 10), contact: str(f, 'contact').slice(0, 200) || null, note: str(f, 'note').slice(0, 500) || null, active: f.get('active') === 'on',
  }).eq('id', str(f, 'id'))
  back(error ? 'err' : 'ok', error ? 'Modification impossible (nom déjà utilisé ?).' : 'Entreprise enregistrée.', path)
}
