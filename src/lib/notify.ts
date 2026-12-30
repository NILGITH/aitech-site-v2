import 'server-only'
import { after } from 'next/server'
import { accessToken, decrypt } from './payment'
import { publicClient } from './supabase'
import { SITE_URL } from './site'

/**
 * Notifications : e-mail via Resend, WhatsApp via Kapso.
 * Les clés API sont chiffrées en base (même clé maîtresse que Kkiapay) et ne sont lues que côté serveur.
 */
type Row = {
  email_enabled: boolean; resend_key_enc: string | null; email_from: string | null; email_reply_to: string | null; admin_emails: string | null
  whatsapp_enabled: boolean; kapso_key_enc: string | null; kapso_phone_number_id: string | null; wa_template: string | null; wa_template_lang: string
  admin_whatsapp: string | null; notify_client: boolean; notify_admin: boolean
}
export type Config = Row & { resendKey: string | null; kapsoKey: string | null; anthropicKey: string | null; anthropic_model: string | null }

export async function loadConfig(): Promise<Config | null> {
  const token = accessToken()
  const db = publicClient()
  if (!token || !db) return null
  const { data, error } = await db.rpc('notification_private_config', { p_token: token })
  if (error || !data) return null
  const r = data as Row
  return { ...r, resendKey: decrypt(r.resend_key_enc), kapsoKey: decrypt(r.kapso_key_enc), anthropicKey: decrypt((r as unknown as { anthropic_key_enc: string | null }).anthropic_key_enc ?? null), anthropic_model: (r as unknown as { anthropic_model: string | null }).anthropic_model ?? null }
}

export async function log(channel: string, recipient: string, event: string, ok: boolean, detail: string) {
  const token = accessToken(), db = publicClient()
  if (!token || !db) return
  await db.rpc('log_notification', { p_token: token, p_channel: channel, p_recipient: recipient, p_event: event, p_ok: ok, p_detail: detail })
}

/** Numéro au format international sans « + » (Côte d'Ivoire par défaut pour les numéros locaux à 10 chiffres). */
export function toWa(phone: string): string | null {
  const d = phone.replace(/\D/g, '')
  if (phone.trim().startsWith('+') || d.startsWith('00')) return d.replace(/^00/, '') || null
  if (d.length === 10) return `225${d}`
  if (d.length >= 11) return d
  return null
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

type Contact = { phones: string[]; email: string; address: string }
const FACT_ROWS = (facts: [string, string][]) => facts.map(([k, v]) => `<tr><td style="padding:9px 0;width:38%;font-size:13px;color:#6B7686;border-bottom:1px solid #E6EBF2;vertical-align:top">${esc(k)}</td><td style="padding:9px 0;font-size:15px;font-weight:600;color:#0B2545;border-bottom:1px solid #E6EBF2">${esc(v)}</td></tr>`).join('')
const CODE = /^(?:Votre code(?: de connexion)?|Code)\s*:\s*(\d{4,8})$/i

/** Modèle d'e-mail AITECH : bandeau marine, titre éditorial, encadré d'informations, bouton, pied de page avec coordonnées. */
function html(title: string, lines: string[], cta?: { label: string; url: string }, facts?: [string, string][], contact?: Contact, signatureUrl?: string) {
  const body = lines.map((l) => {
    const m = CODE.exec(l.trim())
    if (m) return `<table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:22px auto"><tr><td style="background:#F3F7FD;border:1px solid #CFE0F7;border-radius:14px;padding:16px 34px;font-family:'Courier New',monospace;font-size:34px;font-weight:700;letter-spacing:10px;color:#0B2545">${m[1]}</td></tr></table>`
    return `<p style="margin:0 0 14px;font-size:16px;line-height:1.65;color:#2F3A4A">${esc(l)}</p>`
  }).join('')
  const pre = esc((lines.find((l) => l.trim() && !/^Bonjour/i.test(l)) ?? title).slice(0, 110))
  const phones = contact?.phones?.length ? contact.phones.join(' · ') : ''
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#E9EEF5;font-family:Helvetica,Arial,sans-serif;color:#2F3A4A">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${pre}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#E9EEF5"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:22px;overflow:hidden;box-shadow:0 10px 34px rgba(11,37,69,.12)">
<tr><td style="background:#0B2545;padding:30px 36px 26px">
<img src="${SITE_URL}/images/logo-white.png" alt="Aitech" height="42" style="display:block;height:42px;width:auto;border:0">
<p style="margin:14px 0 0;font-size:12px;letter-spacing:3px;color:#8FB8F2;text-transform:uppercase">Connecter &middot; Innover &middot; Transformer</p></td></tr>
<tr><td style="height:4px;line-height:4px;font-size:0;background:#318CF7">&nbsp;</td></tr>
<tr><td style="padding:38px 36px 8px">
<h1 style="margin:0 0 20px;font-family:Georgia,'Times New Roman',serif;font-size:28px;line-height:1.25;font-weight:700;color:#0B2545">${esc(title)}</h1>
${body}
${signatureUrl ? `<p style="margin:18px 0 6px"><img src="${esc(signatureUrl)}" alt="Signature" style="display:block;max-width:100%;max-height:220px;height:auto;border:0"></p>` : ''}
${facts?.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;background:#F7F9FC;border-radius:14px;padding:6px 20px"><tr><td style="padding:6px 20px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${FACT_ROWS(facts)}</table></td></tr></table>` : ''}
${cta ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:26px 0 12px"><tr><td style="border-radius:999px;background:#1A62BC"><a href="${cta.url}" style="display:inline-block;padding:15px 30px;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:999px">${esc(cta.label)} &rarr;</a></td></tr></table>` : ''}
</td></tr>
<tr><td style="padding:22px 36px 30px"><p style="margin:0;font-size:13px;line-height:1.6;color:#6B7686;border-top:1px solid #E6EBF2;padding-top:18px">Une question ? Répondez simplement à ce message${phones ? ` ou appelez-nous au ${esc(phones)}` : ''}.</p></td></tr>
<tr><td style="background:#0B2545;padding:22px 36px"><p style="margin:0 0 4px;font-size:13px;font-weight:700;color:#ffffff">AITECH Côte d'Ivoire</p>
<p style="margin:0;font-size:12.5px;line-height:1.7;color:#A9BAD3">${contact?.address ? `${esc(contact.address)}<br>` : ''}${contact?.email ? `${esc(contact.email)} &middot; ` : ''}<a href="${SITE_URL}" style="color:#8FB8F2;text-decoration:none">${SITE_URL.replace(/^https?:\/\//, '')}</a></p></td></tr>
</table>
<p style="margin:16px 0 0;font-size:11.5px;color:#7C8797">Message automatique envoyé par AITECH Côte d'Ivoire.</p>
</td></tr></table></body></html>`
}

async function siteContact(): Promise<Contact | undefined> {
  try { const { getSettings } = await import('./data'); const s = await getSettings(); return { phones: s.phones ?? [], email: s.email ?? '', address: s.address ?? '' } } catch { return undefined }
}

export async function sendEmail(c: Config, to: string, subject: string, title: string, lines: string[], event: string, cta?: { label: string; url: string }, facts?: [string, string][], opts?: { cc?: string[]; attachments?: { filename: string; content: string }[]; signatureUrl?: string }) {
  if (!c.email_enabled || !c.resendKey || !c.email_from || !to) {
    const why = [!c.email_enabled && 'canal e-mail désactivé', !c.resendKey && 'clé Resend absente ou illisible (vérifier PAYMENT_ENCRYPTION_KEY)', !c.email_from && 'expéditeur non défini', !to && 'destinataire vide'].filter(Boolean).join(', ')
    await log('email', to || '(vide)', event, false, `non envoyé : ${why}`)
    return false
  }
  try {
    const contact = await siteContact()
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${c.resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: c.email_from, to: [to], cc: opts?.cc?.length ? opts.cc : undefined, attachments: opts?.attachments?.length ? opts.attachments : undefined, subject, reply_to: c.email_reply_to || undefined,
        html: html(title, lines, cta, facts, contact, opts?.signatureUrl), text: [title, '', ...lines, ...(facts ?? []).map(([k, v]) => `${k} : ${v}`), cta ? `\n${cta.label} : ${cta.url}` : ''].join('\n'),
      }),
    })
    const body = await r.text()
    await log('email', to, event, r.ok, r.ok ? 'envoyé' : body.slice(0, 300))
    return r.ok
  } catch (e) { await log('email', to, event, false, String(e)); return false }
}

/** WhatsApp : modèle approuvé (obligatoire hors fenêtre de 24 h) avec 2 variables {{1}} nom et {{2}} message.
 *  Si le modèle est refusé (pas encore approuvé, par exemple), on retente en message texte, accepté dans les 24 h suivant un message du client. */
export async function sendWhatsApp(c: Config, phone: string, name: string, message: string, event: string) {
  const to = toWa(phone)
  if (!c.whatsapp_enabled || !c.kapsoKey || !c.kapso_phone_number_id || !to) return false
  const url = `https://api.kapso.ai/meta/whatsapp/v24.0/${encodeURIComponent(c.kapso_phone_number_id)}/messages`
  const post = async (payload: object) => {
    const r = await fetch(url, { method: 'POST', headers: { 'X-API-Key': c.kapsoKey!, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
    return { ok: r.ok, body: await r.text() }
  }
  const flat = message.replace(/\s*\n\s*/g, ' · ').replace(/\s{4,}/g, ' ').slice(0, 900)
  const text = { messaging_product: 'whatsapp', to, type: 'text', text: { body: `Bonjour ${name},\n${message}` } }
  try {
    if (c.wa_template) {
      const t = await post({ messaging_product: 'whatsapp', to, type: 'template', template: { name: c.wa_template, language: { code: c.wa_template_lang || 'fr' },
        components: [{ type: 'body', parameters: [{ type: 'text', text: name.slice(0, 60) }, { type: 'text', text: flat }] }] } })
      if (t.ok) { await log('whatsapp', to, event, true, `modèle ${c.wa_template}`); return true }
      const r = await post(text)
      await log('whatsapp', to, event, r.ok, r.ok ? `texte (modèle refusé : ${t.body.slice(0, 160)})` : `modèle : ${t.body.slice(0, 200)} | texte : ${r.body.slice(0, 200)}`)
      return r.ok
    }
    const r = await post(text)
    await log('whatsapp', to, event, r.ok, r.ok ? 'texte' : r.body.slice(0, 300))
    return r.ok
  } catch (e) { await log('whatsapp', to, event, false, String(e)); return false }
}

export type Notice = {
  event: string
  client?: { name: string; email?: string; phone?: string; subject: string; title: string; lines: string[]; cta?: { label: string; url: string } }
  /** to: 'direction' = DG + DAF uniquement (alertes financières) ; wa: false = pas de WhatsApp (envoyé à part). */
  admin?: { subject: string; lines: string[]; to?: 'direction'; wa?: false }
}

async function deliver(n: Notice) {
  const c = await loadConfig()
  if (!c) return
  const jobs: Promise<unknown>[] = []
  if (n.client && c.notify_client) {
    const { name, email, phone, subject, title, lines, cta } = n.client
    if (email) jobs.push(sendEmail(c, email, subject, title, [`Bonjour ${name},`, ...lines], n.event, cta))
    if (phone) jobs.push(sendWhatsApp(c, phone, name, [...lines, cta ? `${cta.label} : ${cta.url}` : ''].filter(Boolean).join('\n'), n.event))
  }
  if (n.admin && n.admin.to === 'direction') {
    // Alertes financières : DG et DAF uniquement, par e-mail et WhatsApp
    const token = accessToken(), db = publicClient()
    const { data } = token && db ? await db.rpc('direction_contacts_cron', { p_token: token }) : { data: null }
    for (const d of (Array.isArray(data) ? data : []) as { name: string | null; email: string | null; phone: string | null }[]) {
      if (d.email) jobs.push(sendEmail(c, d.email, `[Site] ${n.admin.subject}`, n.admin.subject, n.admin.lines, `${n.event}:direction`, { label: 'Ouvrir la comptabilité', url: `${SITE_URL}/admin/compta` }))
      if (d.phone) jobs.push(sendWhatsApp(c, d.phone, d.name || 'direction', `${n.admin.subject}\n${n.admin.lines.join('\n')}`, `${n.event}:direction`))
    }
  } else if (n.admin && c.notify_admin) {
    for (const to of (c.admin_emails ?? '').split(/[,;\s]+/).filter(Boolean)) jobs.push(sendEmail(c, to, `[Site] ${n.admin.subject}`, n.admin.subject, n.admin.lines, `${n.event}:admin`, { label: 'Ouvrir le backoffice', url: `${SITE_URL}/admin` }))
    if (n.admin.wa !== false) for (const ph of (c.admin_whatsapp ?? '').split(/[,;]+/).map((s) => s.trim()).filter(Boolean)) jobs.push(sendWhatsApp(c, ph, 'équipe AITECH', `${n.admin.subject}\n${n.admin.lines.join('\n')}`, `${n.event}:admin`))
  }
  await Promise.allSettled(jobs)
}

/** Envoie après la réponse : le visiteur n'attend jamais les e-mails ni WhatsApp. */
export function notify(n: Notice) {
  after(() => deliver(n).catch(() => undefined))
}

export const fcfa = (n: number) => `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`.replace(/ /g, ' ')
export const payLink = (reference: string) => `${SITE_URL}/paiement?ref=${reference}`
