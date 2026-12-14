'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { getAccess } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { aiComplete, aiConfigured, parseJson, type AiDoc } from '@/lib/ai'
import type { FormState } from '@/app/actions'

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
export type ProjTask = { title: string; starts?: string; due?: string; assignee?: string; detail?: string }

async function ctx() {
  const a = await getAccess()
  if (!a) redirect('/equipe/login')
  const db = await sessionClient()
  if (!db) redirect('/equipe/login')
  return { a, db }
}

/** Crée un projet de développement (développeurs web, mobile, DevOps et direction). */
export async function createProject(_: FormState, f: FormData): Promise<FormState> {
  const { a, db } = await ctx()
  const name = str(f, 'name')
  if (name.length < 2) return { ok: false, message: 'Donnez un nom au projet.' }
  const date = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(str(f, k)) ? str(f, k) : null)
  const { data, error } = await db.from('dev_projects').insert({ name: name.slice(0, 120), client: str(f, 'client').slice(0, 120) || null, description: str(f, 'description').slice(0, 1500) || null, starts: date('starts'), ends: date('ends'), owner: a.user_id }).select('id').single()
  if (error || !data) return { ok: false, message: "Vous n'avez pas le droit de créer un projet (réservé aux développeurs, DevOps et à la direction)." }
  revalidatePath('/equipe/projets')
  redirect(`/equipe/projets/${data.id}`)
}

export async function setProjectStatus(f: FormData) {
  const { db } = await ctx()
  const status = str(f, 'status')
  if (!['planifie', 'en_cours', 'suspendu', 'termine'].includes(status)) return
  await db.from('dev_projects').update({ status }).eq('id', str(f, 'id'))
  revalidatePath('/equipe/projets', 'layout')
}

/** Enregistre un fichier déjà envoyé dans le stockage privé « projets ». */
export async function registerProjectFile(projectId: string, path: string, name: string, size: number, kind: string): Promise<FormState> {
  const { a, db } = await ctx()
  if (!path.startsWith(`${projectId}/`)) return { ok: false, message: 'Chemin invalide.' }
  const { error } = await db.from('dev_project_files').insert({ project_id: projectId, path, name: name.slice(0, 200), size, kind: ['cahier', 'planning', 'autre'].includes(kind) ? kind : 'autre', uploaded_by: a.user_id })
  if (error) return { ok: false, message: "Le fichier n'a pas pu être enregistré." }
  revalidatePath(`/equipe/projets/${projectId}`)
  return { ok: true, message: 'Fichier enregistré.' }
}

export async function fileLink(fileId: string): Promise<string | null> {
  const { db } = await ctx()
  const { data: f } = await db.from('dev_project_files').select('path, name').eq('id', fileId).single()
  if (!f) return null
  const { data } = await db.storage.from('projets').createSignedUrl(f.path, 120, { download: f.name })
  return data?.signedUrl ?? null
}

/** Crée une tâche par ligne, avec ses dates, dans la journée du responsable. */
export async function addProjectTasks(projectId: string, tasks: ProjTask[]): Promise<FormState> {
  const { db } = await ctx()
  const clean = tasks.slice(0, 300).map((t) => ({ title: String(t.title ?? '').slice(0, 160), starts: t.starts || null, due: t.due || null, assignee: t.assignee || null, detail: String(t.detail ?? '').slice(0, 400) }))
  const { data, error } = await db.rpc('project_add_tasks', { p_project: projectId, p_tasks: clean })
  if (error) return { ok: false, message: "Les tâches n'ont pas pu être créées (droits ou dates invalides)." }
  revalidatePath(`/equipe/projets/${projectId}`); revalidatePath('/equipe')
  return { ok: true, message: `${data} tâche(s) créée(s) et ajoutée(s) aux journées des responsables.` }
}

/** Demande à l’IA de lister les tâches d'un cahier des charges (PDF ou Word). Rien n'est créé avant validation par le développeur. */
export async function extractTasks(fileId: string): Promise<{ ok: boolean; message: string; tasks?: ProjTask[] }> {
  const { db } = await ctx()
  if (!(await aiConfigured()).length) return { ok: false, message: "L'IA n'est pas activée : la direction doit saisir au moins une clé dans Paramètres › Assistance IA." }
  const { data: f } = await db.from('dev_project_files').select('path, name, project_id').eq('id', fileId).single()
  if (!f) return { ok: false, message: 'Fichier introuvable.' }
  const { data: blob } = await db.storage.from('projets').download(f.path)
  if (!blob) return { ok: false, message: 'Le fichier ne peut pas être lu.' }
  const buf = Buffer.from(await blob.arrayBuffer())
  if (buf.length > 12 * 1024 * 1024) return { ok: false, message: 'Fichier trop lourd pour l’analyse (12 Mo maximum).' }
  const lower = f.name.toLowerCase()
  let doc: AiDoc
  if (lower.endsWith('.pdf')) doc = { kind: 'pdf', base64: buf.toString('base64'), name: f.name }
  else if (lower.endsWith('.docx')) {
    const mammoth = await import('mammoth')
    const { value } = await mammoth.extractRawText({ buffer: buf })
    doc = { kind: 'text', text: value.slice(0, 120000) }
  } else if (/\.(txt|md|csv)$/.test(lower)) doc = { kind: 'text', text: buf.toString('utf8').slice(0, 120000) }
  else return { ok: false, message: 'Format non pris en charge pour l’analyse : utilisez PDF, Word (.docx) ou texte.' }
  const prompt = `Voici le cahier des charges d'un projet de développement. Découpe-le en tâches de réalisation concrètes (une action par tâche, 5 à 60 tâches, ordre logique). Réponds UNIQUEMENT par un tableau JSON, sans texte autour : [{"title":"...","detail":"une phrase","starts":"AAAA-MM-JJ ou vide","due":"AAAA-MM-JJ ou vide"}]. Ne mets une date que si le document en donne une ; n'invente aucune date.`
  const r = await aiComplete({ doc, messages: [{ role: 'user', content: prompt }], maxTokens: 6000 })
  if (!r.ok) return { ok: false, message: r.message }
  const arr = parseJson<ProjTask[]>(r.text) ?? []
  const iso = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '')
  const tasks = arr.filter((t) => t && typeof t.title === 'string' && t.title.trim()).slice(0, 80).map((t) => ({ title: t.title.trim(), detail: t.detail ?? '', starts: iso(t.starts), due: iso(t.due) }))
  if (!tasks.length) return { ok: false, message: 'Aucune tâche trouvée dans ce document.' }
  return { ok: true, message: `${tasks.length} tâches proposées (par ${r.provider}). Relisez-les, corrigez les dates, puis validez.`, tasks }
}


const uuid = (v: string) => (/^[0-9a-f-]{36}$/i.test(v) ? v : null)
const back = (id: string, msg: string, err = false): never => redirect(`/equipe/projets/${id}?${err ? 'err' : 'ok'}=${encodeURIComponent(msg)}`)

/** Modifie les informations du projet et ses rattachements (devis, client, budget). */
export async function updateProject(f: FormData) {
  const { db } = await ctx()
  const id = str(f, 'id'), name = str(f, 'name')
  if (name.length < 2) back(id, 'Donnez un nom au projet.', true)
  const date = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(str(f, k)) ? str(f, k) : null)
  const status = ['planifie', 'en_cours', 'suspendu', 'termine'].includes(str(f, 'status')) ? str(f, 'status') : 'en_cours'
  const row: Record<string, unknown> = { name: name.slice(0, 120), client: str(f, 'client').slice(0, 120) || null, description: str(f, 'description').slice(0, 1500) || null, starts: date('starts'), ends: date('ends'), status }
  if (f.has('links')) {
    const budget = Number(str(f, 'budget').replace(/\s/g, '').replace(',', '.'))
    row.budget = str(f, 'budget') && Number.isFinite(budget) && budget >= 0 ? budget : null
    row.quote_id = uuid(str(f, 'quote_id')); row.infra_client_id = uuid(str(f, 'infra_client_id'))
  }
  const { data, error } = await db.from('dev_projects').update(row).eq('id', id).select('id')
  if (error || !data?.length) back(id, "Modification refusée : seuls le créateur du projet et la direction peuvent le modifier.", true)
  revalidatePath('/equipe/projets', 'layout')
  back(id, 'Projet mis à jour.')
}

/** Supprime le projet ; les tâches sont conservées (détachées) ou supprimées avec lui. */
export async function deleteProject(f: FormData) {
  const { a, db } = await ctx()
  const id = str(f, 'id')
  const password = String(f.get('password') ?? '')
  if (!password) back(id, 'Saisissez votre mot de passe pour confirmer la suppression.', true)
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anon) back(id, 'Vérification impossible pour le moment.', true)
  const { createClient } = await import('@supabase/supabase-js')
  const chk = await createClient(url!, anon!, { auth: { persistSession: false, autoRefreshToken: false } }).auth.signInWithPassword({ email: a.email, password })
  if (chk.error) back(id, 'Mot de passe incorrect : rien n’a été supprimé.', true)
  const { data: files } = await db.from('dev_project_files').select('path').eq('project_id', id)
  const { error } = await db.rpc('project_remove', { p_project: id, p_keep_tasks: str(f, 'tasks') !== 'delete' })
  if (error) back(id, 'Suppression refusée : seuls le créateur du projet et la direction peuvent le supprimer.', true)
  if (files?.length) await db.storage.from('projets').remove(files.map((x) => x.path as string))
  revalidatePath('/equipe/projets', 'layout'); revalidatePath('/equipe')
  redirect('/equipe/projets?ok=' + encodeURIComponent('Projet supprimé.'))
}

/** Rattache (ou détache) des tâches existantes au projet. */
export async function setProjectTasks(f: FormData) {
  const { db } = await ctx()
  const id = str(f, 'id'), attach = str(f, 'mode') !== 'detach'
  const ids = f.getAll('task').map(String).filter((x) => uuid(x))
  if (!ids.length) back(id, 'Cochez au moins une tâche.', true)
  const { data, error } = await db.rpc('project_set_tasks', { p_project: id, p_ids: ids, p_attach: attach })
  if (error) back(id, 'Action refusée pour ces tâches.', true)
  revalidatePath(`/equipe/projets/${id}`); revalidatePath('/equipe')
  back(id, `${data} tâche(s) ${attach ? 'rattachée(s) au projet' : 'détachée(s) du projet'}.`)
}

/** Rattache une facture ou une dépense de la comptabilité au projet (droit Comptabilité requis). */
export async function linkAccounting(f: FormData) {
  const { db } = await ctx()
  const id = str(f, 'id'), kind = str(f, 'kind') === 'expense' ? 'expense' : 'invoice', on = str(f, 'on') !== 'off'
  const target = uuid(str(f, 'target'))
  if (!target) back(id, `Choisissez ${kind === 'expense' ? 'une dépense' : 'une facture'}.`, true)
  const { error } = await db.rpc('project_link_accounting', { p_project: id, p_kind: kind, p_id: target, p_on: on })
  if (error) back(id, 'Action refusée : le droit Comptabilité est nécessaire.', true)
  revalidatePath(`/equipe/projets/${id}`)
  back(id, on ? 'Élément comptable rattaché au projet.' : 'Élément comptable détaché du projet.')
}
