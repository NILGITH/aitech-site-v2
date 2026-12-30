/** Types et règles communes du module Tâches (utilisables côté serveur et côté navigateur). */

export const POSTES = {
  dg: 'Direction générale (DG)',
  technicien: 'Technicien réseau & maintenance',
  devops: 'DevOps',
  dev_web: 'Développeur web',
  dev_mobile: 'Développeur mobile',
  commercial: 'Commercial',
  resp_com: 'Responsable commercial & marketing',
  community: 'Community manager / Com digitale',
  admin: 'Admin / comptabilité',
  daf: 'Direction administrative et financière (DAF)',
  cyber: 'Consultant cybersécurité',
} as const
export type Poste = keyof typeof POSTES
export const POSTE_KEYS = Object.keys(POSTES) as Poste[]
export const postesLabel = (l: readonly string[] | null | undefined) => (l ?? []).filter(isPoste).map((k) => POSTES[k]).join(' + ')
export const isPoste = (p: unknown): p is Poste => typeof p === 'string' && p in POSTES

export const STATUS = { a_faire: 'À faire', en_cours: 'En cours', fait: 'Fait', bloque: 'Bloqué' } as const
export type Status = keyof typeof STATUS

export type Step = { id: string; task_id: string; position: number; label: string; done: boolean }
export type Task = {
  steps?: Step[]; ref_type?: string | null; ref_id?: string | null; transfer_by?: string | null; transfer_unseen?: boolean; transfer_note?: string | null
  id: string; user_id: string; day: string; template_id: string | null; source: 'modele' | 'manuelle' | 'dg'
  freq: string | null; time_slot: string | null; title: string; detail: string | null; deliverable: string | null; tool: string | null
  optional: boolean; priority?: string | null; ticket_id?: string | null; status: Status; due: string | null; proof: string | null; comment: string | null; done_at: string | null
}
export type Metric = { id: string; poste: Poste; label: string; t1: number; t2: number; t3: number; proof: string | null; position: number }
export type Report = {
  user_id: string; day: string; metrics: Record<string, number>; summary: string | null; blockers: string | null; tomorrow: string | null
  opportunity: string | null; dg_note: string | null; dg_note_at: string | null; submitted_at: string
}
export type Phase = { phase: number; label: string; starts: string; ends: string }

/** Date du jour à Abidjan (UTC+0, sans changement d'heure). */
export const today = () => new Date().toISOString().slice(0, 10)
export const addDays = (d: string, n: number) => new Date(new Date(`${d}T12:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10)
export const isoDow = (d: string) => ((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7) + 1
export const prevWorkday = (d: string) => { let x = addDays(d, -1); while (isoDow(x) > 5) x = addDays(x, -1); return x }
export const longDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
export const shortDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
export const clock = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Abidjan' })

/** Phase de relance du jour : 1 (J1-J30), 2 (J31-J90), 3 (J91-J200), 4 (consolidation, objectifs de la phase 3). */
export function phaseOf(day: string, phases: Phase[]): Phase | null {
  if (!phases.length) return null
  const sorted = [...phases].sort((a, b) => a.phase - b.phase)
  return sorted.find((p) => day >= p.starts && day <= p.ends) ?? (day < sorted[0].starts ? sorted[0] : sorted[sorted.length - 1])
}
/** Jour J de la relance (J1 = premier jour de la phase 1), ou null avant le lancement. */
export function relanceDay(day: string, phases: Phase[]): number | null {
  const first = [...phases].sort((a, b) => a.phase - b.phase)[0]
  if (!first || day < first.starts) return null
  return Math.round((new Date(`${day}T12:00:00Z`).getTime() - new Date(`${first.starts}T12:00:00Z`).getTime()) / 86400000) + 1
}
export const metricTarget = (m: Metric, phase: number) => (phase <= 1 ? m.t1 : phase === 2 ? m.t2 : m.t3)

/** Règle du classeur : vert = objectif atteint, orange = 70 à 99 %, rouge = moins de 70 %. */
export type Level = 'ok' | 'mid' | 'low' | 'none'
export const level = (pct: number | null): Level => (pct == null ? 'none' : pct >= 100 ? 'ok' : pct >= 70 ? 'mid' : 'low')
export const LEVEL_LABEL: Record<Level, string> = { ok: 'Objectif atteint', mid: 'Presque', low: 'En retard', none: '—' }

export function metricPct(value: number | undefined, target: number): number | null {
  if (!target) return null
  return Math.round(((value ?? 0) / target) * 100)
}

/** Avancement d'une journée : tâches terminées et objectifs chiffrés du rapport. */
export function dayScore(tasks: Task[], report: Pick<Report, 'metrics'> | null | undefined, metrics: Metric[], phase: number) {
  const req = tasks.filter((t) => !t.optional)
  const done = req.filter((t) => t.status === 'fait').length
  const taskPct = req.length ? Math.round((done / req.length) * 100) : null
  const list = metrics.map((m) => metricPct(report?.metrics?.[m.id], metricTarget(m, phase))).filter((x): x is number => x != null)
  const metricPctAvg = report && list.length ? Math.round(list.reduce((n, x) => n + Math.min(x, 100), 0) / list.length) : null
  const parts = [taskPct, metricPctAvg].filter((x): x is number => x != null)
  const global = parts.length ? Math.round(parts.reduce((n, x) => n + x, 0) / parts.length) : null
  return { done, total: req.length, taskPct, metricPct: metricPctAvg, global }
}

export const AXES: Record<string, string> = { A: 'Gouvernance', B: 'Commercial', C: 'Marketing', D: 'Offres', E: 'Opérations', F: 'Finance', G: 'RH', H: 'Conformité', I: 'Croissance' }
export const ACTION_STATUS = ['À lancer', 'En cours', 'Terminé', 'En retard', 'Abandonné'] as const

export const fmtNum = (n: number | null | undefined, unit = '') => (n == null ? '—' : `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(n).replace(/ /g, ' ')}${unit ? ` ${unit}` : ''}`)
