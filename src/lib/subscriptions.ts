import 'server-only'
import { accessToken } from './payment'
import { loadConfig, sendEmail, sendWhatsApp } from './notify'
import { publicClient } from './supabase'
import { SITE_URL } from './site'

export const CATS: Record<string, string> = { internet: 'Internet', messagerie: 'Messagerie', domaine: 'Nom de domaine', serveur: 'Serveur / hébergement', licence: 'Licence logiciel', telephonie: 'Téléphonie', autre: 'Autre' }
export const PERIODS: Record<string, string> = { mensuel: 'Mensuel', trimestriel: 'Trimestriel', semestriel: 'Semestriel', annuel: 'Annuel', biennal: 'Tous les 2 ans' }
export const PER_YEAR: Record<string, number> = { mensuel: 12, trimestriel: 4, semestriel: 2, annuel: 1, biennal: 0.5 }
export const amountText = (n: number, cur: string) => `${new Intl.NumberFormat('fr-FR').format(n)} ${cur}`.replace(/ /g, ' ')

type Due = { id: string; name: string; category: string; provider: string | null; reference: string | null; amount: number; currency: string; period: string; next_due: string; days_left: number; auto_renew: boolean; owner: { name: string | null; email: string | null; phone: string | null } | null }

const when = (d: number) => d > 1 ? `dans ${d} jours` : d === 1 ? 'demain' : d === 0 ? 'aujourd’hui' : d === -1 ? 'hier (en retard)' : `il y a ${-d} jours (en retard)`

/** Rappels quotidiens des abonnements : dès 7 jours avant l'échéance puis toutes les 48 h (J-7, J-5, J-3, J-1, J, J+2…) tant qu'elle n'est pas réglée. Chaque rappel n'est envoyé qu'une fois. */
export async function runSubscriptionCron() {
  const token = accessToken(), db = publicClient(), c = await loadConfig()
  if (!token || !db || !c) return { sent: 0, reason: 'configuration incomplète' }
  const { data, error } = await db.rpc('subscriptions_due', { p_token: token })
  if (error) return { sent: 0, reason: 'lecture impossible' }
  const { data: dirRaw } = await db.rpc('direction_contacts_cron', { p_token: token })
  const dir = (Array.isArray(dirRaw) ? dirRaw : []) as { name: string | null; email: string | null; phone: string | null }[]
  let sent = 0
  for (const s of (data ?? []) as Due[]) {
    const late = s.days_left < 0
    const subject = `${late ? 'Abonnement en retard' : 'Abonnement à payer'} : ${s.name} (${when(s.days_left)})`
    const lines = [`${late ? 'Attention : l’' : 'L’'}échéance de l’abonnement « ${s.name} » est ${when(s.days_left)}${late ? '' : ' le ' + new Date(s.next_due).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}.`,
      s.auto_renew ? 'Renouvellement automatique prévu : vérifiez que le moyen de paiement est approvisionné.' : 'Pensez à régler avant la date pour éviter toute coupure de service.']
    const facts: [string, string][] = [['Service', s.name], ['Catégorie', CATS[s.category] ?? s.category], ['Fournisseur', s.provider || '—'], ['Montant', amountText(Number(s.amount), s.currency)], ['Échéance', new Date(s.next_due).toLocaleDateString('fr-FR')], ...(s.reference ? [['Référence', s.reference] as [string, string]] : [])]
    const emails = new Set<string>(), phones = new Set<string>()
    if (s.owner?.email) emails.add(s.owner.email.toLowerCase())
    if (s.owner?.phone) phones.add(s.owner.phone)
    // Les rappels d'abonnement vont à la direction (DG + DAF) ; le responsable de l'abonnement les reçoit aussi.
    for (const d of dir) { if (d.email) emails.add(d.email.toLowerCase()); if (d.phone) phones.add(d.phone) }
    let ok = false
    for (const to of emails) ok = (await sendEmail(c, to, subject, late ? 'Abonnement en retard' : 'Abonnement à payer', ['Bonjour,', ...lines], 'subscription_reminder', { label: 'Voir les abonnements', url: `${SITE_URL}/admin/abonnements` }, facts)) || ok
    const text = `${late ? '⚠️ ' : ''}${s.name} : ${amountText(Number(s.amount), s.currency)}, échéance ${when(s.days_left)}. ${SITE_URL}/admin/abonnements`
    for (const p of phones) ok = (await sendWhatsApp(c, p, s.owner?.name?.split(' ')[0] || 'bonjour', text.slice(0, 700), 'subscription_reminder')) || ok
    if (ok) { sent++; await db.rpc('subscription_reminded', { p_token: token, p_id: s.id, p_due: s.next_due, p_stage: s.days_left }) }
  }
  return { sent }
}
