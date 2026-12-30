import 'server-only'
import { after } from 'next/server'
import { cookies } from 'next/headers'
import { accessToken } from './payment'
import { publicClient } from './supabase'
import { loadConfig, sendEmail, sendWhatsApp } from './notify'

export const KINDS: Record<string, string> = {
  assistance: 'Assistance',
  maintenance: 'Maintenance',
  incident: 'Résolution de problème',
  information: 'Demande d’information',
  videosurveillance: 'Vidéosurveillance',
}
export const KIND_HINT: Record<string, string> = {
  assistance: 'Un besoin d’aide ou d’accompagnement',
  maintenance: 'Entretien, mise à jour, contrôle',
  incident: 'Quelque chose ne fonctionne plus',
  information: 'Une question, un conseil, un renseignement',
  videosurveillance: 'Caméras, enregistreur, accès aux images',
}
export const PRIORITIES: Record<string, string> = { basse: 'Basse', normale: 'Normale', haute: 'Haute', urgente: 'Urgente' }
export const STATUS: Record<string, string> = { ouvert: 'Ouvert', assigne: 'Assigné', en_cours: 'En cours', en_attente: 'En attente du client', resolu: 'Résolu', cloture: 'Clôturé' }
export const STATUS_TONE: Record<string, string> = { ouvert: 'warn', assigne: 'info', en_cours: 'info', en_attente: 'warn', resolu: 'ok', cloture: 'ok' }
export type Kind = { slug: string; label: string; hint: string | null; icon: string; active: boolean; builtin: boolean }
/** Types de demande (base de données) ; les types d'origine servent de secours. Met aussi à jour KINDS pour ticketPath et les libellés. */
export async function getKinds(): Promise<Kind[]> {
  const r = await rpc<Kind[]>('infra_kinds_list', {})
  const list: Kind[] = r?.length ? r : Object.entries(KINDS).map(([slug, label]) => ({ slug, label, hint: KIND_HINT[slug] ?? null, icon: slug, active: true, builtin: true }))
  for (const k of Object.keys(KINDS)) delete KINDS[k]
  for (const k of list) { KINDS[k.slug] = k.label; if (k.hint) KIND_HINT[k.slug] = k.hint }
  return list
}
export const FREQ: Record<string, string> = { hebdo: 'Chaque semaine', mensuel: 'Chaque mois', trimestriel: 'Chaque trimestre', semestriel: 'Chaque semestre', annuel: 'Chaque année' }
export const RESERVED_SLUGS = ['ticket', 'admin', 'api', 'connexion']

export const COOKIE = 'infra_session'
export const SESSION_HOURS = 12

export type Session = { name: string | null; phone: string | null; email: string | null; client: { id: string; name: string; slug: string; logo_url: string | null; accent?: string | null; welcome?: string | null; hours?: string | null; help_text?: string | null } | null }
export type Brand = { name: string; logo_url: string | null; welcome: string | null; accent: string | null; hours: string | null; help_text: string | null; domain?: string | null }
export type SubOpt = { id: string; label: string; description: string | null; hint: string | null; priority: string }
export type Opt = { id: string; kind: string; label: string; description: string | null; hint: string | null; subs: SubOpt[] }
export const ticketPath = (t: { kind: string; option_label?: string | null; suboption_label?: string | null }) => [KINDS[t.kind], t.option_label, t.suboption_label].filter(Boolean).join(' › ')
export type TicketRow = { id: string; number: string; kind: string; option_label: string | null; suboption_label: string | null; priority: string; subject: string; status: string; created_at: string; updated_at: string; requester_name: string }
export type TicketEvent = { kind: string; side: 'client' | 'equipe'; author: string | null; body: string | null; created_at: string; files?: ChatFile[] }
export type ChatFile = { name: string; path: string; size: number; type: string }
export type TicketFull = { ticket: { id: string; number: string; kind: string; option_label: string | null; suboption_label: string | null; priority: string; subject: string; description: string; status: string; created_at: string; resolution: string | null; requester_name: string; technician: string | null }; events: TicketEvent[] }

/** Appel d'une fonction protégée par la clé du serveur (les espaces clients ne sont pas des comptes Supabase). */
export async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T | null> {
  const token = accessToken()
  const db = publicClient()
  if (!token || !db) return null
  const { data, error } = await db.rpc(fn, { p_token: token, ...args })
  if (error) return null
  return data as T
}

export async function sessionToken() {
  return (await cookies()).get(COOKIE)?.value ?? null
}

export async function getSession(): Promise<Session | null> {
  const t = await sessionToken()
  if (!t || !/^[a-f0-9]{48}$/.test(t)) return null
  return rpc<Session>('infra_session_get', { p_session: t })
}

/** WhatsApp à toute l'équipe d'infogérance (tous les comptes actifs ayant accès à l'infogérance), après la réponse. */
export function tellTeam(message: string, event: string, link?: string) {
  after(async () => {
    try {
      const c = await loadConfig()
      if (!c) return
      const team = await rpc<{ name: string | null; phone: string | null }[]>('infra_team_contacts', {})
      const text = link ? `${message}\n${link}` : message
      await Promise.allSettled((team ?? []).filter((m) => m.phone).map((m) => sendWhatsApp(c, m.phone!, (m.name || 'équipe').split(' ')[0], text, event)))
    } catch { /* la notification ne doit jamais bloquer l'action */ }
  })
}

/** Envoie un message à une personne (WhatsApp et e-mail), après la réponse. */
export function tell(p: { name: string; email?: string | null; phone?: string | null }, subject: string, title: string, lines: string[], event: string, cta?: { label: string; url: string }, opts?: { facts?: [string, string][]; wa?: 'fallback' | 'always' }) {
  after(async () => {
    try {
      const c = await loadConfig()
      if (!c) return
      const jobs: Promise<unknown>[] = []
      // L'e-mail est le canal principal ; WhatsApp ne sert que sans e-mail, ou pour les alertes qui doivent être vues tout de suite.
      if (p.email) jobs.push(sendEmail(c, p.email, subject, title, [`Bonjour ${p.name},`, ...lines], event, cta, opts?.facts))
      if (p.phone && (!p.email || opts?.wa === 'always')) jobs.push(sendWhatsApp(c, p.phone, p.name, [...lines, cta ? `${cta.label} : ${cta.url}` : ''].filter(Boolean).join('\n'), event))
      await Promise.allSettled(jobs)
    } catch { /* la notification ne doit jamais bloquer l'action */ }
  })
}

export const stLabel = (t: { status: string; archived_at?: string | null }) => (t.archived_at ? 'Archivé' : STATUS[t.status])
export const dt = (s: string | null | undefined) => (s ? new Date(s).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Africa/Abidjan' }) : '—')
export const d10 = (s: string | null | undefined) => (s ? new Date(s).toLocaleDateString('fr-FR', { timeZone: 'Africa/Abidjan' }) : '—')
export function duration(ms: number | null) {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return '—'
  const m = Math.round(ms / 60000)
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  if (h < 48) return `${h} h ${String(m % 60).padStart(2, '0')}`
  return `${Math.round(h / 24)} j`
}
