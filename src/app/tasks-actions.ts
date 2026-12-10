'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { after } from 'next/server'
import { sessionClient } from '@/lib/supabase'
import { can, getAccess, type Perm } from '@/lib/access'
import { loadConfig, sendEmail, sendWhatsApp } from '@/lib/notify'
import { SITE_URL } from '@/lib/site'
import { ACTION_STATUS, isPoste, POSTES, today, type Status } from '@/lib/tasks'
import type { FormState } from '@/app/actions'

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
const num = (v: string) => { const n = Number(v.replace(',', '.')); return Number.isFinite(n) ? n : 0 }

async function need(perm: Perm) {
  const a = await getAccess()
  if (!a) redirect('/equipe/login')
  if (!can(a, perm)) redirect(perm === 'taches' ? '/admin' : `/admin?refus=${perm}`)
  const db = await sessionClient()
  if (!db) redirect('/equipe/login')
  return { a, db }
}

/** Connexion de l'espace équipe (e-mail et mot de passe, comme le backoffice). */
export async function teamSignIn(_: FormState, f: FormData): Promise<FormState> {
  const db = await sessionClient()
  if (!db) return { ok: false, message: "La base de données n'est pas encore connectée." }
  const { error } = await db.auth.signInWithPassword({ email: str(f, 'email'), password: String(f.get('password') ?? '') })
  if (error) return { ok: false, message: 'E-mail ou mot de passe incorrect.' }
  const { data: acc } = await db.rpc('my_access')
  const a = acc as { active?: boolean; permissions?: string[] } | null
  if (!a?.active) { await db.auth.signOut(); return { ok: false, message: "Ce compte n'a pas (ou plus) accès. Contactez la direction." } }
  redirect('/equipe')
}

export async function teamSignOut() {
  const db = await sessionClient()
  await db?.auth.signOut()
  redirect('/equipe/login')
}

/** Change l'état d'une tâche : Fait, En cours, Bloqué ou à refaire, avec preuve et commentaire facultatifs. */
export async function setTaskStatus(f: FormData) {
  const { db } = await need('taches')
  const status = str(f, 'status') as Status
  await db.rpc('task_set_status', { p_id: str(f, 'id'), p_status: status, p_proof: str(f, 'proof'), p_comment: str(f, 'comment') })
  revalidatePath('/equipe'); revalidatePath('/admin/taches', 'layout')
}

/** Ajoute une tâche personnelle pour aujourd'hui. */
export async function addMyTask(_: FormState, f: FormData): Promise<FormState> {
  const { a, db } = await need('taches')
  const title = str(f, 'title')
  if (title.length < 3) return { ok: false, message: 'Décrivez la tâche en quelques mots.' }
  const { error } = await db.from('task_instances').insert({ user_id: a.user_id, day: today(), source: 'manuelle', freq: 'ponctuelle', title: title.slice(0, 200), detail: str(f, 'detail').slice(0, 1000) || null, created_by: a.user_id })
  if (error) return { ok: false, message: "La tâche n'a pas pu être ajoutée." }
  revalidatePath('/equipe')
  return { ok: true, message: 'Tâche ajoutée à votre journée.' }
}

export async function deleteMyTask(f: FormData) {
  const { db } = await need('taches')
  await db.from('task_instances').delete().eq('id', str(f, 'id')).eq('source', 'manuelle')
  revalidatePath('/equipe')
}

/** Rapport du soir : chiffres du jour, bilan, blocages, plan du lendemain et opportunité commerciale. */
export async function submitReport(_: FormState, f: FormData): Promise<FormState> {
  const { a, db } = await need('taches')
  const day = str(f, 'day')
  const t = today()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > t || day < new Date(new Date(`${t}T12:00:00Z`).getTime() - 2 * 86400000).toISOString().slice(0, 10)) return { ok: false, message: 'Ce rapport ne peut plus être modifié.' }
  const metrics: Record<string, number> = {}
  for (const [k, v] of f.entries()) if (k.startsWith('m_') && String(v).trim() !== '') metrics[k.slice(2)] = num(String(v))
  const row = { user_id: a.user_id, day, metrics, summary: str(f, 'summary').slice(0, 2000) || null, blockers: str(f, 'blockers').slice(0, 2000) || null, tomorrow: str(f, 'tomorrow').slice(0, 2000) || null, opportunity: str(f, 'opportunity').slice(0, 1000) || null, submitted_at: new Date().toISOString() }
  const { data: before } = await db.from('task_reports').select('day').eq('user_id', a.user_id).eq('day', day).maybeSingle()
  const { error } = await db.from('task_reports').upsert(row, { onConflict: 'user_id,day' })
  if (error) return { ok: false, message: "Le rapport n'a pas pu être enregistré. Réessayez." }
  if (!before) {
    const { data: dgs } = await db.rpc('task_dg_contacts')
    const who = a.full_name || a.email
    after(async () => {
      const c = await loadConfig()
      if (!c) return
      const lines = [`${who} (${a.poste ? POSTES[a.poste as keyof typeof POSTES] : 'équipe'}) a envoyé son rapport du ${day}.`,
        ...(row.blockers ? [`Blocages : ${row.blockers}`] : []), ...(row.opportunity ? [`Opportunité : ${row.opportunity}`] : []), ...(row.summary ? [`Bilan : ${row.summary}`] : [])]
      for (const d of (dgs ?? []) as { name: string | null; email: string | null; phone: string | null }[]) {
        if (d.email) await sendEmail(c, d.email, `Rapport du soir : ${who}`, `Rapport du soir de ${who}`, lines, 'task_report', { label: 'Voir le suivi', url: `${SITE_URL}/admin/taches` })
        if (d.phone && row.blockers) await sendWhatsApp(c, d.phone, d.name || 'DG', `Blocage signalé par ${who} : ${row.blockers}`, 'task_report')
      }
    })
  }
  revalidatePath('/equipe'); revalidatePath('/admin/taches', 'layout')
  return { ok: true, message: before ? 'Rapport mis à jour.' : 'Rapport envoyé à la direction. Bonne soirée !' }
}

// ---------- Pilotage (direction)

/** Confie une tâche à une personne de l'équipe, avec une échéance. */
export async function assignTask(_: FormState, f: FormData): Promise<FormState> {
  const { a, db } = await need('taches_equipe')
  const user_id = str(f, 'user_id'), title = str(f, 'title')
  if (!user_id || title.length < 3) return { ok: false, message: 'Choisissez une personne et décrivez la tâche.' }
  const due = str(f, 'due') || today()
  const { error } = await db.from('task_instances').insert({ user_id, day: today(), source: 'dg', freq: 'confiée', title: title.slice(0, 200), detail: str(f, 'detail').slice(0, 1000) || null, due, created_by: a.user_id })
  if (error) return { ok: false, message: "La tâche n'a pas pu être créée." }
  const { data: m } = await db.from('admins').select('email, full_name, phone').eq('user_id', user_id).maybeSingle()
  if (m) after(async () => {
    const c = await loadConfig()
    if (!c) return
    const lines = [`Une tâche vous est confiée : ${title}.`, `À terminer pour le ${due.split('-').reverse().join('/')}.`, ...(str(f, 'detail') ? [str(f, 'detail')] : [])]
    if (m.email) await sendEmail(c, m.email, 'Nouvelle tâche confiée', 'Une tâche vous est confiée', [`Bonjour ${m.full_name ?? ''},`, ...lines], 'task_assign', { label: 'Ouvrir mon espace', url: `${SITE_URL}/equipe` })
    if (m.phone) await sendWhatsApp(c, m.phone, m.full_name ?? 'collègue', lines.join(' '), 'task_assign')
  })
  revalidatePath('/admin/taches', 'layout')
  return { ok: true, message: 'Tâche confiée. La personne la voit dans son espace et reçoit un message.' }
}

/** Relance immédiate d'une personne (e-mail et WhatsApp). */
export async function sendRelance(_: FormState, f: FormData): Promise<FormState> {
  const { db } = await need('taches_equipe')
  const user_id = str(f, 'user_id')
  const { data: m } = await db.from('admins').select('email, full_name, phone').eq('user_id', user_id).maybeSingle()
  if (!m) return { ok: false, message: 'Personne introuvable.' }
  const c = await loadConfig()
  if (!c) return { ok: false, message: 'Notifications non configurées.' }
  const note = str(f, 'note')
  const lines = ['Rappel de la direction : merci de mettre à jour vos tâches et d\'envoyer votre rapport du soir avant 17 h 30.', ...(note ? [note] : [])]
  const a = m.email ? await sendEmail(c, m.email, 'Rappel : tâches et rapport du soir', 'Rappel de la direction', [`Bonjour ${m.full_name ?? ''},`, ...lines], 'task_relance', { label: 'Ouvrir mon espace', url: `${SITE_URL}/equipe` }) : false
  const b = m.phone ? await sendWhatsApp(c, m.phone, m.full_name ?? 'collègue', `${lines.join(' ')} ${SITE_URL}/equipe`, 'task_relance') : false
  if (!a && !b) return { ok: false, message: "Aucun message n'a pu partir (e-mail ou WhatsApp désactivé, ou coordonnées manquantes)." }
  await db.from('task_relances').insert({ user_id, day: today(), kind: 'manuelle', detail: note || null })
  revalidatePath('/admin/taches', 'layout')
  return { ok: true, message: `Relance envoyée${a && b ? ' par e-mail et WhatsApp' : a ? ' par e-mail' : ' par WhatsApp'}.` }
}

/** Retour de la direction sur le rapport du soir. */
export async function saveDgNote(_: FormState, f: FormData): Promise<FormState> {
  const { db } = await need('taches_equipe')
  const { error } = await db.from('task_reports').update({ dg_note: str(f, 'note').slice(0, 1000) || null, dg_note_at: new Date().toISOString() }).eq('user_id', str(f, 'user_id')).eq('day', str(f, 'day'))
  if (error) return { ok: false, message: "Le retour n'a pas pu être enregistré." }
  revalidatePath('/admin/taches', 'layout'); revalidatePath('/equipe')
  return { ok: true, message: 'Retour enregistré : la personne le voit dans son espace.' }
}

/** Poste (pour les tâches), téléphone WhatsApp et nom d'un membre de l'équipe. */
export async function saveMember(_: FormState, f: FormData): Promise<FormState> {
  const { db } = await need('taches_equipe')
  const poste = str(f, 'poste')
  const { error } = await db.from('admins').update({ poste: isPoste(poste) ? poste : null, phone: str(f, 'phone').slice(0, 30) || null, full_name: str(f, 'full_name').slice(0, 120) || null }).eq('user_id', str(f, 'user_id'))
  if (error) return { ok: false, message: "La modification n'a pas pu être enregistrée." }
  revalidatePath('/admin/taches', 'layout')
  return { ok: true, message: 'Enregistré.' }
}

/** Valeur réalisée d'un objectif de relance (cumul) ou d'un KPI. */
export async function saveActual(f: FormData) {
  const { db } = await need('taches_equipe')
  const raw = str(f, 'actual')
  const val = raw === '' ? null : num(raw)
  const table = str(f, 'table')
  if (table === 'task_goals') await db.from('task_goals').update({ actual: val ?? 0, updated_at: new Date().toISOString() }).eq('id', str(f, 'id'))
  else if (table === 'task_kpis') await db.from('task_kpis').update({ actual: val }).eq('id', str(f, 'id'))
  revalidatePath('/admin/taches/objectifs')
}

export async function setActionStatus(f: FormData) {
  const { db } = await need('taches_equipe')
  const status = str(f, 'status')
  if (!(ACTION_STATUS as readonly string[]).includes(status)) return
  await db.from('task_actions').update({ status }).eq('n', Number(str(f, 'id')))
  revalidatePath('/admin/taches/plan')
}
