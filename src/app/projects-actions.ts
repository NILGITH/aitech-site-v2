'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { getAccess } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { loadConfig } from '@/lib/notify'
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

/** Demande à Claude de lister les tâches d'un cahier des charges (PDF ou Word). Rien n'est créé avant validation par le développeur. */
export async function extractTasks(fileId: string): Promise<{ ok: boolean; message: string; tasks?: ProjTask[] }> {
  const { db } = await ctx()
  const c = await loadConfig()
  if (!c?.anthropicKey) return { ok: false, message: "L'assistant n'est pas activé : la direction doit saisir la clé API dans Paramètres > Assistant Claude." }
  const { data: f } = await db.from('dev_project_files').select('path, name, project_id').eq('id', fileId).single()
  if (!f) return { ok: false, message: 'Fichier introuvable.' }
  const { data: blob } = await db.storage.from('projets').download(f.path)
  if (!blob) return { ok: false, message: 'Le fichier ne peut pas être lu.' }
  const buf = Buffer.from(await blob.arrayBuffer())
  if (buf.length > 12 * 1024 * 1024) return { ok: false, message: 'Fichier trop lourd pour l’analyse (12 Mo maximum).' }
  const lower = f.name.toLowerCase()
  let doc: Record<string, unknown>
  if (lower.endsWith('.pdf')) doc = { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: buf.toString('base64') } }
  else if (lower.endsWith('.docx')) {
    const mammoth = await import('mammoth')
    const { value } = await mammoth.extractRawText({ buffer: buf })
    doc = { type: 'text', text: value.slice(0, 120000) }
  } else if (/\.(txt|md|csv)$/.test(lower)) doc = { type: 'text', text: buf.toString('utf8').slice(0, 120000) }
  else return { ok: false, message: 'Format non pris en charge pour l’analyse : utilisez PDF, Word (.docx) ou texte.' }
  const prompt = `Voici le cahier des charges d'un projet de développement. Découpe-le en tâches de réalisation concrètes (une action par tâche, 5 à 60 tâches, ordre logique). Réponds UNIQUEMENT par un tableau JSON, sans texte autour : [{"title":"...","detail":"une phrase","starts":"AAAA-MM-JJ ou vide","due":"AAAA-MM-JJ ou vide"}]. Ne mets une date que si le document en donne une ; n'invente aucune date.`
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', headers: { 'x-api-key': c.anthropicKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: c.anthropic_model || 'claude-sonnet-5-5', max_tokens: 6000, messages: [{ role: 'user', content: [doc, { type: 'text', text: prompt }] }] }),
    })
    if (!r.ok) return { ok: false, message: r.status === 401 ? 'La clé API Anthropic est refusée : la direction doit la vérifier.' : `Claude n'a pas pu analyser le document (erreur ${r.status}).` }
    const j = await r.json() as { content?: { type: string; text?: string }[] }
    const text = (j.content ?? []).filter((x) => x.type === 'text').map((x) => x.text).join('')
    const m = text.match(/\[[\s\S]*\]/)
    const arr = m ? JSON.parse(m[0]) as ProjTask[] : []
    const iso = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '')
    const tasks = arr.filter((t) => t && typeof t.title === 'string' && t.title.trim()).slice(0, 80).map((t) => ({ title: t.title.trim(), detail: t.detail ?? '', starts: iso(t.starts), due: iso(t.due) }))
    if (!tasks.length) return { ok: false, message: 'Aucune tâche trouvée dans ce document.' }
    return { ok: true, message: `${tasks.length} tâches proposées. Relisez-les, corrigez les dates, puis validez.`, tasks }
  } catch { return { ok: false, message: "L'analyse a échoué. Réessayez ou utilisez l'import Excel." } }
}
