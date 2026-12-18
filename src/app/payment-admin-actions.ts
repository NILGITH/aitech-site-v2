'use server'
import { str, requireAdmin } from '@/lib/action-helpers'
import type { FormState, Pay } from '@/app/actions'
import { confirmPayment } from '@/app/actions'
import { revalidatePath } from 'next/cache'
import { accessHash, accessToken, decrypt, encrypt, encryptionReady, type Mode, type PaymentRow } from '@/lib/payment'
import { loadConfig, sendEmail, sendWhatsApp } from '@/lib/notify'
const KIND_OF: Record<string, Pay['kind']> = { AIT: 'order', FOR: 'training', EVT: 'event' }

/** Backoffice : enregistre un paiement Kkiapay que le client n'a pas pu finaliser sur le site (page fermée trop tôt). */
export async function adminVerifyPayment(_: FormState, f: FormData): Promise<FormState> {
  await requireAdmin('parametres.paiements')
  const reference = str(f, 'reference').toUpperCase(), tx = str(f, 'transaction')
  const kind = KIND_OF[reference.slice(0, 3)]
  if (!kind) return { ok: false, message: 'Référence non reconnue (AIT-, FOR- ou EVT-).' }
  return confirmPayment(kind, reference, tx)
}

/** Backoffice : enregistre les réglages Kkiapay. Les clés privées et secrètes sont chiffrées avant d'être stockées. */
export async function savePaymentSettings(_: FormState, f: FormData): Promise<FormState> {
  const db = await requireAdmin('parametres.paiements')
  if (!encryptionReady()) return { ok: false, message: "La clé de chiffrement PAYMENT_ENCRYPTION_KEY n'est pas configurée dans l'environnement du serveur : aucune clé n'a été enregistrée." }
  const { data: current } = await db.from('payment_settings').select('*').eq('id', 1).single()
  const row = (current ?? {}) as Partial<PaymentRow>
  const mode: Mode = str(f, 'mode') === 'live' ? 'live' : 'sandbox'
  const update: Record<string, unknown> = { mode, enabled: f.get('enabled') === 'on', access_hash: accessHash(accessToken()!), updated_at: new Date().toISOString() }
  for (const m of ['sandbox', 'live'] as const) {
    const pub = str(f, `${m}_public`)
    if (pub) update[`${m}_public`] = pub
    for (const k of ['private', 'secret'] as const) {
      const v = str(f, `${m}_${k}`)
      if (v) update[`${m}_${k}_enc`] = encrypt(v)
    }
    if (f.get(`${m}_clear`) === 'on') Object.assign(update, { [`${m}_public`]: null, [`${m}_private_enc`]: null, [`${m}_secret_enc`]: null })
  }
  const merged = { ...row, ...update } as PaymentRow
  for (const m of ['sandbox', 'live'] as const) {
    const vals = [merged[`${m}_public`], decrypt(merged[`${m}_private_enc`]), decrypt(merged[`${m}_secret_enc`])].filter(Boolean)
    if (new Set(vals).size < vals.length) return { ok: false, message: `Les clés ${m === 'live' ? 'de production' : 'sandbox'} sont identiques entre elles : la clé publique, la clé privée et la clé secrète sont trois valeurs différentes. Recopiez chacune depuis le tableau de bord Kkiapay.` }
  }
  if (merged.live_public && merged.live_public === merged.sandbox_public) return { ok: false, message: 'La clé publique de production est identique à la clé sandbox : vérifiez que vous avez copié les clés du bon environnement dans Kkiapay.' }
  if (merged.enabled && !(merged[`${mode}_public`] && merged[`${mode}_private_enc`] && merged[`${mode}_secret_enc`])) {
    return { ok: false, message: `Impossible d'activer le paiement : les trois clés ${mode === 'live' ? 'de production' : 'sandbox'} doivent être renseignées.` }
  }
  const { error } = await db.from('payment_settings').update(update).eq('id', 1)
  if (error) return { ok: false, message: "L'enregistrement a échoué. Réessayez." }
  revalidatePath('/admin/parametres/paiements')
  return { ok: true, message: `Réglages enregistrés. Paiement en ligne ${merged.enabled ? `activé en mode ${mode === 'live' ? 'production' : 'sandbox (test)'}` : 'désactivé'}.` }
}

/** Backoffice : règles du paiement en plusieurs fois, par module. */
export async function saveInstallmentRules(_: FormState, f: FormData): Promise<FormState> {
  const db = await requireAdmin('parametres.echeances')
  for (const kind of ['order', 'training', 'event']) {
    const n = (k: string, d: number) => { const v = Number(str(f, `${kind}_${k}`)); return Number.isFinite(v) && str(f, `${kind}_${k}`) !== '' ? Math.round(v) : d }
    const row = {
      enabled: f.get(`${kind}_enabled`) === 'on', max_installments: Math.min(12, Math.max(2, n('max', 3))), min_amount_xof: Math.max(0, n('min', 0)),
      deposit_percent: Math.min(99, Math.max(1, n('deposit', 40))), interval_days: Math.min(180, Math.max(1, n('interval', 30))),
      deadline_days: kind === 'order' ? null : Math.max(0, n('deadline', 0)), updated_at: new Date().toISOString(),
    }
    const { error } = await db.from('installment_rules').update(row).eq('kind', kind)
    if (error) return { ok: false, message: "L'enregistrement a échoué. Réessayez." }
  }
  revalidatePath('/admin/parametres/echeances')
  return { ok: true, message: 'Règles du paiement en plusieurs fois enregistrées. Elles s’appliquent aux nouvelles commandes et inscriptions.' }
}

/** Backoffice : réglages des notifications. Les clés Resend et Kapso sont chiffrées comme celles de Kkiapay. */
export async function saveNotificationSettings(_: FormState, f: FormData): Promise<FormState> {
  const db = await requireAdmin('parametres.notifications')
  if (!encryptionReady()) return { ok: false, message: "La clé de chiffrement PAYMENT_ENCRYPTION_KEY n'est pas configurée dans l'environnement du serveur." }
  const update: Record<string, unknown> = {
    email_enabled: f.get('email_enabled') === 'on', email_from: str(f, 'email_from') || null, email_reply_to: str(f, 'email_reply_to') || null, admin_emails: str(f, 'admin_emails') || null,
    whatsapp_enabled: f.get('whatsapp_enabled') === 'on', kapso_phone_number_id: str(f, 'kapso_phone_number_id') || null, wa_template: str(f, 'wa_template') || null,
    wa_template_lang: str(f, 'wa_template_lang') || 'fr', admin_whatsapp: str(f, 'admin_whatsapp') || null,
    notify_client: f.get('notify_client') === 'on', notify_admin: f.get('notify_admin') === 'on',
    access_hash: accessHash(accessToken()!), updated_at: new Date().toISOString(),
  }
  if (str(f, 'resend_key')) update.resend_key_enc = encrypt(str(f, 'resend_key'))
  if (str(f, 'kapso_key')) update.kapso_key_enc = encrypt(str(f, 'kapso_key'))
  if (f.get('resend_clear') === 'on') update.resend_key_enc = null
  if (f.get('kapso_clear') === 'on') update.kapso_key_enc = null
  if (update.email_from && !/^(.+<)?[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+>?$/.test(String(update.email_from))) return { ok: false, message: 'Adresse d’expédition non valide. Exemple : AITECH <notifications@aitech-ci.com>' }
  const { error } = await db.from('notification_settings').update(update).eq('id', 1)
  if (error) return { ok: false, message: "L'enregistrement a échoué. Réessayez." }
  revalidatePath('/admin/parametres/notifications')
  return { ok: true, message: 'Réglages des notifications enregistrés.' }
}

/** Backoffice : envoie un message de test sur un canal. */
export async function sendTestNotification(_: FormState, f: FormData): Promise<FormState> {
  await requireAdmin('parametres.notifications')
  const c = await loadConfig()
  if (!c) return { ok: false, message: 'Enregistrez d’abord les réglages.' }
  const to = str(f, 'to'), channel = str(f, 'channel')
  if (!to) return { ok: false, message: 'Indiquez un destinataire.' }
  const ok = channel === 'whatsapp'
    ? await sendWhatsApp(c, to, 'équipe AITECH', 'Ceci est un message de test envoyé depuis le backoffice du site AITECH.', 'test')
    : await sendEmail(c, to, 'Test des notifications AITECH', 'Les notifications fonctionnent', ['Ceci est un e-mail de test envoyé depuis le backoffice du site AITECH.'], 'test')
  revalidatePath('/admin/parametres/notifications')
  return ok ? { ok: true, message: `Message de test envoyé à ${to}.` } : { ok: false, message: 'L’envoi a échoué : le détail de l’erreur est dans le journal ci-dessous. Vérifiez que le canal est activé et la clé renseignée.' }
}

