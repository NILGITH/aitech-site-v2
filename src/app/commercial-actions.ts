'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { sessionClient } from '@/lib/supabase'
import { can, getAccess, type Perm } from '@/lib/access'
import { today } from '@/lib/tasks'
import { CLIENT_TYPES, LEAD_KINDS, LEAD_STATUS, PROSPECT_STATUS } from '@/lib/commercial'
import type { FormState } from '@/app/actions'

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
const date = (f: FormData, k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(str(f, k)) ? str(f, k) : null)

async function need(perm: Perm) {
  const a = await getAccess()
  if (!a) redirect('/equipe/login')
  if (!can(a, perm)) redirect(`/admin?refus=${perm}`)
  const db = await sessionClient()
  if (!db) redirect('/equipe/login')
  return { a, db }
}
const refresh = () => revalidatePath('/equipe/commercial')

async function log(db: Awaited<ReturnType<typeof need>>['db'], lead: string, kind: string, body: string, by: string) {
  await db.from('crm_activities').insert({ lead_id: lead, kind, body: body.slice(0, 1000), by_name: by })
}

/** Crée ou modifie une piste du pipeline. */
export async function saveLead(_: FormState, f: FormData): Promise<FormState> {
  const { a, db } = await need('commercial.pipeline.modifier')
  const name = str(f, 'name')
  if (name.length < 2) return { ok: false, message: 'Donnez un nom à la piste.' }
  const kind = str(f, 'kind'), status = str(f, 'status')
  const row = {
    name: name.slice(0, 300), client_type: str(f, 'client_type') in CLIENT_TYPES ? str(f, 'client_type') : 'entreprise', kind: kind in LEAD_KINDS ? kind : 'entreprise', status: status in LEAD_STATUS ? status : 'a_contacter',
    deadline: date(f, 'deadline'), followup_on: date(f, 'followup_on'),
    contact_name: str(f, 'contact_name') || null, contact_email: str(f, 'contact_email') || null, contact_phone: str(f, 'contact_phone') || null,
    source_url: str(f, 'source_url') || null, note: str(f, 'note').slice(0, 2000) || null, updated_at: new Date().toISOString(),
  }
  const id = str(f, 'id')
  if (id) {
    const { error } = await db.from('crm_leads').update(row).eq('id', id)
    if (error) return { ok: false, message: "La piste n'a pas pu être modifiée." }
  } else {
    const { data, error } = await db.from('crm_leads').insert({ ...row, owner_id: a.user_id, created_by: a.user_id }).select('id').single()
    if (error || !data) return { ok: false, message: "La piste n'a pas pu être créée." }
    await log(db, data.id as string, 'note', 'Piste créée.', a.full_name || a.email)
  }
  refresh()
  return { ok: true, message: id ? 'Piste enregistrée.' : 'Piste ajoutée au pipeline.' }
}

export async function setLeadStatus(f: FormData) {
  const { a, db } = await need('commercial.pipeline.modifier')
  const id = str(f, 'id'), status = str(f, 'status')
  if (!id || !(status in LEAD_STATUS)) return
  const upd: Record<string, unknown> = { status, updated_at: new Date().toISOString() }
  const fu = date(f, 'followup_on')
  if (fu) upd.followup_on = fu
  else if (status === 'envoye') upd.followup_on = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10)
  else if (['clos', 'gagne', 'repondu'].includes(status)) upd.followup_on = null
  await db.from('crm_leads').update(upd).eq('id', id)
  await log(db, id, 'statut', `Statut : ${LEAD_STATUS[status as keyof typeof LEAD_STATUS]}${upd.followup_on ? ` (relance le ${upd.followup_on})` : ''}`, a.full_name || a.email)
  refresh()
}

export async function addLeadNote(f: FormData) {
  const { a, db } = await need('commercial.pipeline.modifier')
  const id = str(f, 'id'), body = str(f, 'body')
  if (!id || body.length < 2) return
  await log(db, id, ['email', 'appel'].includes(str(f, 'kind')) ? str(f, 'kind') : 'note', body, a.full_name || a.email)
  await db.from('crm_leads').update({ updated_at: new Date().toISOString() }).eq('id', id)
  refresh()
}

/** Transforme une piste en tâche de la journée (ou d'un jour futur) de la personne connectée. */
export async function leadToTask(f: FormData) {
  const { a, db } = await need('commercial.pipeline.modifier')
  if (!can(a, 'taches')) return
  const id = str(f, 'id')
  const { data: l } = await db.from('crm_leads').select('name, kind, status, deadline, followup_on, note, contact_email, contact_phone').eq('id', id).maybeSingle()
  if (!l) return
  const t = today()
  const target = (l.followup_on as string | null) ?? (l.deadline as string | null) ?? t
  let day = target > t ? target : t
  const w = new Date(`${day}T12:00:00Z`).getUTCDay()
  if (w === 6 || w === 0) day = new Date(new Date(`${day}T12:00:00Z`).getTime() + (w === 6 ? 2 : 1) * 864e5).toISOString().slice(0, 10)
  const verb = l.status === 'envoye' || l.status === 'a_relancer' ? 'Relancer' : l.status === 'brouillon' ? 'Envoyer le dossier' : 'Traiter la piste'
  const detail = [LEAD_KINDS[l.kind as keyof typeof LEAD_KINDS], l.deadline ? `Date limite : ${l.deadline}` : '', l.contact_email, l.contact_phone, l.note].filter(Boolean).join(' · ').slice(0, 1000)
  const { error } = await db.from('task_instances').insert({ user_id: a.user_id, day, due: (l.deadline as string | null) ?? null, source: 'manuelle', freq: 'ponctuelle', title: `${verb} : ${l.name}`.slice(0, 200), detail: detail || null, created_by: a.user_id })
  if (error) return
  await log(db, id, 'tache', `Convertie en tâche pour le ${day}.`, a.full_name || a.email)
  revalidatePath('/equipe'); refresh()
}

export async function deleteLead(f: FormData) {
  const { db } = await need('commercial.pipeline.supprimer')
  await db.from('crm_leads').delete().eq('id', str(f, 'id'))
  refresh()
}

export async function saveProspect(_: FormState, f: FormData): Promise<FormState> {
  const { a, db } = await need('commercial.prospection.modifier')
  const name = str(f, 'name')
  if (name.length < 2) return { ok: false, message: 'Donnez un nom.' }
  const row = { client_type: str(f, 'client_type') === 'particulier' ? 'particulier' : 'entreprise', name: name.slice(0, 200), platform: str(f, 'platform') || null, profile_url: str(f, 'profile_url') || null, contact_name: str(f, 'contact_name') || null, note: str(f, 'note').slice(0, 1000) || null, followup_on: date(f, 'followup_on'), updated_at: new Date().toISOString() }
  const { error } = await db.from('crm_prospects').insert({ ...row, owner_id: a.user_id })
  if (error) return { ok: false, message: "L'ajout a échoué." }
  refresh()
  return { ok: true, message: 'Prospect ajouté.' }
}

/** Changement d'étape : J+3 après un premier contact, J+7 après une discussion. */
export async function setProspectStatus(f: FormData) {
  const { db } = await need('commercial.prospection.modifier')
  const status = str(f, 'status')
  if (!(status in PROSPECT_STATUS)) return
  const days = status === 'contacte' ? 3 : status === 'discussion' ? 7 : 0
  await db.from('crm_prospects').update({ status, followup_on: days ? new Date(Date.now() + days * 864e5).toISOString().slice(0, 10) : null, updated_at: new Date().toISOString() }).eq('id', str(f, 'id'))
  refresh()
}

export async function saveCompetitor(_: FormState, f: FormData): Promise<FormState> {
  const { db } = await need('commercial.veille.modifier')
  const name = str(f, 'name')
  if (name.length < 2) return { ok: false, message: 'Donnez le nom du concurrent.' }
  const row = { name: name.slice(0, 200), role: str(f, 'role') || null, summary: str(f, 'summary').slice(0, 1000) || null, threat: str(f, 'threat').slice(0, 600) || null, signal: str(f, 'signal').slice(0, 600) || null, signal_on: date(f, 'signal_on'), updated_at: new Date().toISOString() }
  const { error } = await db.from('crm_competitors').upsert(row, { onConflict: 'name' })
  if (error) return { ok: false, message: "L'enregistrement a échoué." }
  refresh()
  return { ok: true, message: 'Concurrent enregistré.' }
}

/** Suggestions des IA : la personne qui prospecte valide (la piste entre dans le pipeline) ou écarte. */
export async function decideSuggestion(f: FormData) {
  const { a, db } = await need('commercial.pipeline.modifier')
  const id = str(f, 'id'), table = str(f, 'table') === 'prospect' ? 'crm_prospects' : 'crm_leads'
  if (!id) return
  if (str(f, 'decision') === 'refuser') {
    if (table === 'crm_leads') { await db.from('crm_leads').update({ status: 'clos', followup_on: null, note: 'Suggestion écartée.', updated_at: new Date().toISOString() }).eq('id', id); await log(db, id, 'statut', 'Suggestion écartée.', a.full_name || a.email) }
    else await db.from('crm_prospects').update({ status: 'perdu', updated_at: new Date().toISOString() }).eq('id', id)
  } else {
    await db.from(table).update({ status: 'a_contacter', updated_at: new Date().toISOString() }).eq('id', id)
    if (table === 'crm_leads') {
      await log(db, id, 'statut', 'Suggestion validée : la piste entre dans le pipeline.', a.full_name || a.email)
      if (str(f, 'decision') === 'tache') { const g = new FormData(); g.set('id', id); await leadToTask(g) }
    }
  }
  refresh()
}
