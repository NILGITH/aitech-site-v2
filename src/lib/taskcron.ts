import 'server-only'
import { ADMIN_URL } from '@/lib/site'
import { accessToken } from './payment'
import { loadConfig, sendEmail, sendWhatsApp, type Config } from './notify'
import { publicClient } from './supabase'
import { longDate, postesLabel, today, type Poste } from './tasks'

type Row = { user_id: string; name: string | null; email: string | null; phone: string | null; poste: Poste; postes?: Poste[]; open?: number; late?: number; titles?: string[]; open_prev?: number; no_report?: boolean }
type Contact = { name: string | null; email: string | null; phone: string | null }
const first = (n: string | null) => (n || '').split(' ')[0] || 'bonjour'
const link = { label: 'Ouvrir mon espace', url: `${ADMIN_URL}/equipe` }

async function tell(c: Config, r: Row, subject: string, title: string, lines: string[], event: string) {
  // L'e-mail est le canal prioritaire ; WhatsApp ne prend le relais que si l'e-mail n'a pas pu partir.
  const mailed = r.email ? await sendEmail(c, r.email, subject, title, [`Bonjour ${first(r.name)},`, ...lines], event, link) : false
  if (!mailed && r.phone) await sendWhatsApp(c, r.phone, first(r.name), `${lines.join(' ')} ${link.url}`.slice(0, 700), event)
}

/** Relances automatiques de l'équipe : matin (programme + point de la veille) et fin de journée (rapport du soir). */
export async function runTaskCron(kind: 'matin' | 'rapport' | 'hier', day = today()) {
  if (day < '2026-12-14') return { kind, sent: 0, reason: 'les tâches démarrent le lundi 14 décembre 2026' }
  const token = accessToken(), db = publicClient(), c = await loadConfig()
  if (!token || !db || !c) return { kind, sent: 0, reason: 'configuration incomplète' }
  const { data, error } = await db.rpc('tasks_cron', { p_token: token, p_kind: kind, p_day: day })
  if (error || !data) return { kind, sent: 0, reason: 'lecture impossible' }
  const { rows, dg } = data as { rows: Row[]; dg: Contact[] }
  let sent = 0
  if (kind === 'matin') {
    for (const r of rows) {
      const n = r.open ?? 0
      const top = (r.titles ?? []).slice(0, 5).map((t) => `• ${t}`)
      const lines = [`Votre journée du ${longDate(day)} : ${n} tâche${n > 1 ? 's' : ''} au programme.`, ...top, ...(top.length < (r.titles?.length ?? 0) ? [`… et ${(r.titles?.length ?? 0) - top.length} autres dans votre espace.`] : []),
        ...(r.late ? [`${r.late} tâche${r.late > 1 ? 's' : ''} en retard à rattraper.`] : []), 'Rapport du soir à envoyer avant 17 h 30.']
      await tell(c, r, 'Votre programme du jour', `Bonne journée ${first(r.name)} !`, lines, 'task_morning'); sent++
    }
  } else if (kind === 'rapport') {
    for (const r of rows) {
      await tell(c, r, 'Rapport du soir à envoyer', 'Votre rapport du soir', [`Votre rapport du soir n'est pas encore envoyé : merci de le saisir avant 17 h 30.`, ...(r.open ? [`${r.open} tâche${(r.open ?? 0) > 1 ? 's restent' : ' reste'} à terminer ou à justifier.`] : [])], 'task_report_reminder'); sent++
    }
  } else {
    const issues = rows.filter((r) => r.no_report || (r.late ?? 0) > 0 || (r.open_prev ?? 0) > 0)
    for (const r of issues) {
      const lines = [...(r.no_report ? ['Votre rapport d\'hier n\'a pas été envoyé : saisissez-le dès ce matin.'] : []), ...((r.open_prev ?? 0) > 0 ? [`${r.open_prev} tâche${(r.open_prev ?? 0) > 1 ? 's' : ''} d'hier non terminée${(r.open_prev ?? 0) > 1 ? 's' : ''}.`] : []), ...((r.late ?? 0) > 0 ? [`${r.late} tâche${(r.late ?? 0) > 1 ? 's' : ''} en retard.`] : [])]
      await tell(c, r, 'Point de la veille', 'À rattraper aujourd\'hui', lines, 'task_yesterday'); sent++
    }
    const summary = issues.length
      ? issues.map((r) => `${r.name || r.email} (${postesLabel(r.postes?.length ? r.postes : [r.poste])}) : ${[r.no_report ? 'rapport manquant' : '', (r.open_prev ?? 0) > 0 ? `${r.open_prev} tâche(s) non terminée(s)` : '', (r.late ?? 0) > 0 ? `${r.late} en retard` : ''].filter(Boolean).join(', ')}`)
      : ['Toute l\'équipe est à jour : rapports envoyés et tâches terminées.']
    for (const d of dg ?? []) {
      if (d.email) await sendEmail(c, d.email, 'Point de l\'équipe : la veille', 'Point de l\'équipe', ['Bonjour,', ...summary], 'task_dg_summary', { label: 'Ouvrir le suivi', url: `${ADMIN_URL}/admin/taches` })
      if (d.phone) await sendWhatsApp(c, d.phone, first(d.name), summary.join(' · ').slice(0, 700), 'task_dg_summary')
    }
  }
  return { kind, sent }
}
