'use server'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { COOKIE, KINDS, ticketPath, SESSION_HOURS, getSession, rpc, sessionToken, tell } from '@/lib/infra'
import { loadConfig, notify, sendEmail, sendWhatsApp } from '@/lib/notify'
import { SITE_URL } from '@/lib/site'

export type OtpState = { step: 'target' | 'code'; target?: string; message?: string; error?: boolean }

const clean = (v: FormDataEntryValue | null, max = 200) => String(v ?? '').trim().slice(0, max)

/** Étape 1 : demande du code. Étape 2 : vérification du code et ouverture de la session. */
export async function otpAction(_: OtpState, f: FormData): Promise<OtpState> {
  const slug = clean(f.get('slug'), 80)
  const step = clean(f.get('step'), 10)
  const target = clean(f.get('target'), 160)
  if (step === 'code') {
    const code = clean(f.get('code'), 10).replace(/\D/g, '')
    const r = await rpc<{ ok: boolean; session?: string }>('infra_otp_verify', { p_slug: slug, p_target: target, p_code: code })
    if (!r?.ok || !r.session) return { step: 'code', target, error: true, message: 'Code incorrect ou expiré. Vérifiez le code reçu ou demandez-en un nouveau.' }
    ;(await cookies()).set(COOKIE, r.session, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: SESSION_HOURS * 3600 })
    redirect(slug ? `/assistance/${slug}` : '/assistance')
  }
  if (!target) return { step: 'target', error: true, message: slug ? 'Saisissez votre adresse e-mail professionnelle.' : 'Saisissez votre numéro WhatsApp.' }
  const r = await rpc<{ ok: boolean; sent?: boolean; error?: string; code?: string; channel?: string; target?: string; name?: string; phone?: string | null; email?: string | null }>('infra_otp_request', { p_slug: slug, p_target: target })
  if (!r) return { step: 'target', error: true, message: 'Le service est momentanément indisponible. Réessayez dans un instant.' }
  if (!r.ok) {
    const m = r.error === 'trop' ? 'Trop de demandes. Patientez une heure avant de redemander un code.' : r.error === 'telephone' ? 'Pour un accès particulier, saisissez votre numéro WhatsApp.' : r.error === 'email' ? 'L’accès entreprise se fait uniquement avec votre adresse e-mail professionnelle.' : slug ? 'Adresse e-mail invalide.' : 'Numéro invalide.'
    return { step: 'target', error: true, message: m }
  }
  if (r.sent && r.code && r.target) {
    const c = await loadConfig()
    if (c) {
      const text = `Votre code de connexion AITECH : ${r.code}. Il est valable 10 minutes. Ne le communiquez à personne.`
      // Le code part sur tous les canaux connus du contact : WhatsApp et e-mail.
      const jobs: Promise<unknown>[] = []
      if (r.email) jobs.push(sendEmail(c, r.email, `Votre code de connexion : ${r.code}`, 'Votre code de connexion', [`Votre code : ${r.code}`, 'Il est valable 10 minutes. Ne le communiquez à personne.'], 'infra_otp'))
      if (r.phone) jobs.push(sendWhatsApp(c, r.phone, r.name || 'client', text, 'infra_otp'))
      await Promise.allSettled(jobs)
    }
  }
  // Même réponse que le numéro soit connu ou non, pour ne pas révéler qui est client.
  return { step: 'code', target, message: slug ? 'Si cette adresse appartient à l’entreprise, un code à 6 chiffres vient d’être envoyé par e-mail. Saisissez-le ci-dessous.' : 'Si ce numéro est valide, un code à 6 chiffres vient d’être envoyé par WhatsApp. Saisissez-le ci-dessous.' }
}

export async function logout() {
  const t = await sessionToken()
  const s = await getSession()
  if (t) await rpc('infra_session_end', { p_session: t })
  ;(await cookies()).delete(COOKIE)
  redirect(s?.client ? `/assistance/${s.client.slug}` : '/assistance')
}

export type TicketState = { ok?: boolean; message?: string }

export async function createTicket(_: TicketState, f: FormData): Promise<TicketState> {
  const t = await sessionToken()
  const s = await getSession()
  if (!t || !s) return { message: 'Votre session a expiré. Reconnectez-vous.' }
  const kind = clean(f.get('kind'), 30)
  if (!KINDS[kind]) return { message: 'Choisissez le type de demande.' }
  const uuid = (v: FormDataEntryValue | null) => { const x = clean(v, 40); return /^[0-9a-f-]{36}$/i.test(x) ? x : null }
  const r = await rpc<{ ok: boolean; error?: string; id?: string; number?: string; client?: string; name?: string; option?: string | null; suboption?: string | null }>('infra_ticket_create_v2', {
    p_session: t, p_kind: kind, p_option: uuid(f.get('option')), p_suboption: uuid(f.get('suboption')), p_priority: clean(f.get('priority'), 12) || 'normale', p_subject: clean(f.get('subject'), 200), p_description: clean(f.get('description'), 5000), p_name: clean(f.get('name'), 120),
  })
  if (!r?.ok) {
    const m = r?.error === 'nom' ? 'Indiquez votre nom.' : r?.error === 'trop' ? 'Trop de demandes en peu de temps. Réessayez plus tard.' : r?.error === 'session' ? 'Votre session a expiré. Reconnectez-vous.' : r?.error === 'option' ? 'Choisissez votre besoin dans la liste (étapes 2 et 3).' : 'Vérifiez le sujet et la description (quelques mots au minimum).'
    return { message: m }
  }
  const link = `${SITE_URL}/assistance${s.client ? `/${s.client.slug}` : ''}`
  notify({
    event: 'infra_new',
    admin: { subject: `Nouveau ticket ${r.number}`, lines: [`${ticketPath({ kind, option_label: r.option, suboption_label: r.suboption })} · ${s.client?.name ?? 'Particulier'}`, `${r.name} : ${clean(f.get('subject'), 120)}`, 'À assigner dans Infogérance.'] },
  })
  tell({ name: r.name ?? 'client', phone: s.phone, email: s.email }, `Demande ${r.number} reçue`, `Votre demande ${r.number} est enregistrée`, [`Nous avons bien reçu votre demande « ${clean(f.get('subject'), 120)} ».`, 'Un technicien va la prendre en charge. Vous serez prévenu à chaque étape.'], 'infra_client_new', { label: 'Suivre ma demande', url: link }, { facts: [['Référence', r.number ?? ''], ['Type', ticketPath({ kind, option_label: r.option, suboption_label: r.suboption })], ['Sujet', clean(f.get('subject'), 120)]] })
  revalidatePath('/assistance', 'layout')
  redirect(`/assistance/ticket/${r.id}?ok=1`)
}

export async function addComment(_: TicketState, f: FormData): Promise<TicketState> {
  const t = await sessionToken()
  if (!t) return { message: 'Votre session a expiré. Reconnectez-vous.' }
  const id = clean(f.get('id'), 40)
  const r = await rpc<{ ok: boolean; error?: string; number?: string; subject?: string; assigned_to?: string | null }>('infra_comment_add', { p_session: t, p_id: id, p_body: clean(f.get('body'), 3000) })
  if (!r?.ok) return { message: r?.error === 'cloture' ? 'Cette demande est clôturée. Créez une nouvelle demande si besoin.' : 'Écrivez au moins quelques mots.' }
  if (r.assigned_to) {
    const tech = await rpc<{ name: string; email: string | null; phone: string | null }>('infra_staff_contact', { p_user: r.assigned_to })
    if (tech) tell(tech, `Réponse du client sur ${r.number}`, `Le client a répondu sur ${r.number}`, [`Ticket ${r.number} : ${r.subject}`, clean(f.get('body'), 300)], 'infra_tech_reply', { label: 'Répondre au client', url: `${SITE_URL}/admin/infogerance/${id}` }, { facts: [['Ticket', r.number ?? ''], ['Sujet', r.subject ?? '']] })
  } else notify({ event: 'infra_reply', admin: { subject: `Réponse client sur ${r.number}`, lines: [`${r.subject}`, clean(f.get('body'), 300)] } })
  revalidatePath(`/assistance/ticket/${id}`)
  return { ok: true, message: 'Message envoyé.' }
}
