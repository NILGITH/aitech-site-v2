'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { sessionClient } from '@/lib/supabase'
import { can, getAccess, type Perm } from '@/lib/access'
import { today } from '@/lib/tasks'
import { loadConfig, sendEmail } from '@/lib/notify'
import { getMailSignature } from '@/lib/stamp'
import { CLIENT_TYPES, LEAD_KINDS, LEAD_STATUS, PROSPECT_STATUS, RUN_KINDS } from '@/lib/commercial'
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
/** Une piste clôturée ou archivée n'est plus modifiable. */
async function locked(db: Awaited<ReturnType<typeof need>>['db'], id: string) {
  const { data } = await db.from('crm_leads').select('status, archived_at').eq('id', id).maybeSingle()
  return !!data && (data.status === 'clos' || !!data.archived_at)
}
const refresh = () => { revalidatePath('/admin/crm', 'layout') }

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
    if (await locked(db, id)) return { ok: false, message: 'Cette piste est clôturée : elle n’est plus modifiable.' }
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
  if (!id || !(status in LEAD_STATUS) || await locked(db, id)) return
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
  if (!id || body.length < 2 || await locked(db, id)) return
  await log(db, id, ['email', 'appel'].includes(str(f, 'kind')) ? str(f, 'kind') : 'note', body, a.full_name || a.email)
  await db.from('crm_leads').update({ updated_at: new Date().toISOString() }).eq('id', id)
  refresh()
}

/** Transforme une piste en tâche de la journée (ou d'un jour futur) de la personne connectée. */
export async function leadToTask(f: FormData) {
  const { a, db } = await need('commercial.pipeline.modifier')
  if (!can(a, 'taches')) return
  const id = str(f, 'id')
  if (await locked(db, id)) return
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
  if (await locked(db, str(f, 'id'))) return
  await db.from('crm_leads').delete().eq('id', str(f, 'id'))
  refresh()
}

/** Archive une piste clôturée : elle disparaît du suivi courant et reste consultable dans « Archivées ». */
export async function archiveLead(f: FormData) {
  const { a, db } = await need('commercial.pipeline.modifier')
  const id = str(f, 'id')
  const { data: l } = await db.from('crm_leads').select('status, archived_at').eq('id', id).maybeSingle()
  if (!l || l.status !== 'clos' || l.archived_at) return
  await log(db, id, 'statut', 'Piste archivée.', a.full_name || a.email)
  await db.from('crm_leads').update({ archived_at: new Date().toISOString() }).eq('id', id)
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

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const ccOf = (f: FormData) => [...new Set([...f.getAll('cc').map(String), ...str(f, 'cc_extra').split(/[,;\s]+/)].map((x) => x.trim()).filter((x) => EMAIL.test(x)))].slice(0, 12)

/** Prépare un brouillon d'e-mail à partir d'une piste, puis ouvre la boîte d'envoi. */
export async function draftMailFromLead(f: FormData) {
  const { a, db } = await need('commercial.mails.modifier')
  const { data: l } = await db.from('crm_leads').select('id, name, contact_name, contact_email, status, archived_at').eq('id', str(f, 'lead')).maybeSingle()
  if (!l || l.status === 'clos' || l.archived_at) redirect('/admin/crm/suivi')
  const first = String(l.contact_name ?? '').split(' ')[0]
  const { data } = await db.from('crm_emails').insert({ lead_id: l.id, to_name: l.contact_name, to_email: l.contact_email, subject: `AITECH CI : ${String(l.name).split(' — ')[0]}`.slice(0, 200), body: `Bonjour${first ? ` ${first}` : ''},\n\n\n\nCordialement,\nL'équipe AITECH CI`, created_by: a.user_id }).select('id').single()
  revalidatePath('/admin/crm/mails')
  redirect(`/admin/crm/mails${data ? `?ouvert=${data.id}` : ''}`)
}

export async function saveMail(_: FormState, f: FormData): Promise<FormState> {
  const { a, db } = await need('commercial.mails.modifier')
  const to = str(f, 'to_email')
  if (to && !EMAIL.test(to)) return { ok: false, message: "L'adresse du destinataire n'est pas valide." }
  if (str(f, 'subject').length < 2) return { ok: false, message: "Donnez un objet à l'e-mail." }
  const row = { to_name: str(f, 'to_name') || null, to_email: to || null, cc_emails: ccOf(f), subject: str(f, 'subject').slice(0, 200), body: str(f, 'body').slice(0, 12000), updated_at: new Date().toISOString() }
  const id = str(f, 'id')
  if (!id) {
    const { data: created, error: e2 } = await db.from('crm_emails').insert({ ...row, lead_id: str(f, 'lead_id') || null, created_by: a.user_id }).select('id').single()
    if (e2 || !created) return { ok: false, message: "Le brouillon n'a pas pu être enregistré." }
    revalidatePath('/admin/crm/mails')
    redirect(`/admin/crm/mails?ouvert=${created.id}`)
  }
  const { error } = await db.from('crm_emails').update(row).eq('id', id).neq('status', 'envoye')
  if (error) return { ok: false, message: "Le brouillon n'a pas pu être enregistré." }
  revalidatePath('/admin/crm/mails')
  return { ok: true, message: 'Brouillon enregistré.' }
}

/** Envoi en un clic : enregistre les dernières modifications, envoie avec les copies, note l'envoi sur la piste (relance à J+5). */
export async function sendMail(_: FormState, f: FormData): Promise<FormState> {
  const { a, db } = await need('commercial.mails.envoyer')
  const saved = await saveMail(_, f)
  if (!saved.ok) return saved
  const id = str(f, 'id')
  const { data: m } = await db.from('crm_emails').select('*').eq('id', id).maybeSingle()
  if (!m || m.status === 'envoye') return { ok: false, message: 'Cet e-mail est déjà parti.' }
  if (!m.to_email) return { ok: false, message: 'Indiquez le destinataire avant d’envoyer.' }
  const c = await loadConfig()
  const lines = String(m.body).split(/\n+/).map((x) => x.trim()).filter(Boolean)
  const ok = c ? await sendEmail(c, m.to_email, m.subject, m.subject, lines, 'crm_mail', undefined, undefined, { cc: m.cc_emails ?? [], signatureUrl: (await getMailSignature()) ?? undefined }) : false
  const now = new Date().toISOString()
  if (!ok) {
    await db.from('crm_emails').update({ status: 'echec', error: 'Envoi refusé : voir le journal des notifications (canal e-mail, clé Resend, expéditeur).', updated_at: now }).eq('id', id)
    revalidatePath('/admin/crm/mails')
    return { ok: false, message: "L'e-mail n'est pas parti. Vérifiez le canal e-mail dans les paramètres ; le brouillon est conservé." }
  }
  await db.from('crm_emails').update({ status: 'envoye', sent_at: now, sent_by: a.user_id, error: null, updated_at: now }).eq('id', id)
  if (m.lead_id) {
    const { data: l } = await db.from('crm_leads').select('status').eq('id', m.lead_id).maybeSingle()
    const upd: Record<string, unknown> = { updated_at: now }
    if (l && ['a_contacter', 'brouillon', 'a_relancer', 'propose'].includes(l.status as string)) { upd.status = 'envoye'; upd.followup_on = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10) }
    await db.from('crm_leads').update(upd).eq('id', m.lead_id)
    await log(db, m.lead_id as string, 'email', `E-mail envoyé à ${m.to_email} : ${m.subject}${(m.cc_emails ?? []).length ? ` (copie : ${(m.cc_emails as string[]).join(', ')})` : ''}`, a.full_name || a.email)
  }
  revalidatePath('/admin/crm/mails'); revalidatePath('/admin/crm/suivi')
  return { ok: true, message: 'E-mail envoyé.' }
}

export async function deleteMail(f: FormData) {
  const { db } = await need('commercial.mails.modifier')
  await db.from('crm_emails').delete().eq('id', str(f, 'id')).neq('status', 'envoye')
  revalidatePath('/admin/crm/mails')
  redirect('/admin/crm/mails')
}

/** Demande de (re)lancement de la recherche automatique ou de la mise à jour des pistes. */
export async function requestRun(_: FormState, f: FormData): Promise<FormState> {
  const { a, db } = await need('commercial.pipeline.modifier')
  const kind = str(f, 'kind') in RUN_KINDS ? str(f, 'kind') : 'les_deux'
  const { data: open } = await db.from('crm_search_runs').select('id').in('status', ['demandee', 'en_cours']).limit(1)
  if (open && open.length > 0) return { ok: false, message: 'Une exécution est déjà en attente ou en cours : attendez qu’elle se termine.' }
  const { error } = await db.from('crm_search_runs').insert({ kind, status: 'demandee', trigger_by: a.full_name || 'Équipe' })
  if (error) return { ok: false, message: 'La demande n’a pas pu être enregistrée.' }
  refresh()
  return { ok: true, message: 'Demande enregistrée. L’exécution démarre au prochain passage (au plus tard dans l’heure) ; les résultats arrivent en suggestions à valider.' }
}

/** Réglages de la prospection automatique (réseaux, cibles, mots-clés, plafond par jour). */
export async function saveSearchSettings(_: FormState, f: FormData): Promise<FormState> {
  const { a, db } = await need('commercial.prospection.modifier')
  const pick = (k: string, ok: string[]) => f.getAll(k).map(String).filter((x) => ok.includes(x))
  const max = Math.min(20, Math.max(1, Number(str(f, 'max_per_day')) || 8))
  const { error } = await db.from('crm_search_settings').update({
    enabled: f.get('enabled') === 'on',
    networks: pick('networks', ['web', 'linkedin', 'facebook', 'x', 'instagram', 'tiktok']),
    targets: pick('targets', ['entreprises', 'particuliers', 'marches', 'evenements', 'recrutements']),
    keywords: str(f, 'keywords').slice(0, 600), max_per_day: max, updated_at: new Date().toISOString(), updated_by: a.full_name || null,
  }).eq('id', 1)
  if (error) return { ok: false, message: 'Les réglages n’ont pas pu être enregistrés.' }
  refresh()
  return { ok: true, message: 'Réglages enregistrés : la prochaine recherche les appliquera.' }
}
