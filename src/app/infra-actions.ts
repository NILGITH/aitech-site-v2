'use server'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { COOKIE, KINDS, getKinds, ticketPath, SESSION_HOURS, getSession, rpc, sessionToken, tell, tellTeam, type Brand } from '@/lib/infra'
import { loadConfig, notify, sendEmail, sendWhatsApp } from '@/lib/notify'
import { SITE_URL } from '@/lib/site'
import { parseFiles } from '@/lib/infra-files'

export type OtpState = { step: 'target' | 'code'; target?: string; message?: string; error?: boolean }

const clean = (v: FormDataEntryValue | null, max = 200) => String(v ?? '').trim().slice(0, max)


/** Journalise un refus et, à partir de 3 refus en 15 minutes de la même source, alerte l'équipe (WhatsApp et e-mail). */
async function refused(slug: string, client: string | null | undefined, kind: 'domaine' | 'contact' | 'code' | 'trop', target: string, why: string) {
  const ip = ((await headers()).get('x-forwarded-for') ?? '').split(',')[0].trim()
  const r = await rpc<{ n: number }>('infra_security_add', { p_client: client ?? null, p_kind: kind, p_target: target, p_ip: ip })
  const n = r?.n ?? 0
  if (n >= 3 && n % 3 === 0) {
    const b = slug ? await rpc<Brand>('infra_client_brand', { p_slug: slug }) : null
    notify({ event: 'infra_security', admin: { subject: `Alerte sécurité : ${n} tentatives de connexion refusées`, lines: [`Espace : ${b?.name ?? (slug ? slug : 'grand public')}`, `Identifiant saisi : ${target}`, `Motif : ${why}`, ip ? `Adresse IP : ${ip}` : 'Adresse IP inconnue', 'Aucun accès n’a été accordé.'] } })
  }
}

/** Étape 1 : demande du code. Étape 2 : vérification du code et ouverture de la session. */
export async function otpAction(_: OtpState, f: FormData): Promise<OtpState> {
  const slug = clean(f.get('slug'), 80)
  const step = clean(f.get('step'), 10)
  const target = clean(f.get('target'), 160)
  if (step === 'code') {
    const code = clean(f.get('code'), 10).replace(/\D/g, '')
    const r = await rpc<{ ok: boolean; session?: string; client?: string | null; locked?: boolean; replaced?: number; name?: string; email?: string | null; phone?: string | null }>('infra_otp_verify', { p_slug: slug, p_target: target, p_code: code })
    if (!r?.ok || !r.session) {
      await refused(slug, r?.client, 'code', target, r?.locked ? 'code erroné saisi 5 fois, code annulé' : 'code incorrect ou expiré')
      return { step: 'code', target, error: true, message: 'Code incorrect ou expiré. Vérifiez le code reçu ou demandez-en un nouveau.' }
    }
    if (r.replaced) {
      // Connexion simultanée : l'autre session est fermée, la personne et l'équipe sont prévenues.
      const b = slug ? await rpc<Brand>('infra_client_brand', { p_slug: slug }) : null
      const space = b?.name ?? 'AITECH (grand public)'
      notify({ event: 'infra_security', admin: { subject: 'Alerte sécurité : connexion simultanée', lines: [`Espace : ${space}`, `Compte : ${target}`, 'Une nouvelle connexion a été ouverte alors qu’une autre était active : l’ancienne a été fermée.'] } })
      tell({ name: r.name ?? 'client', email: r.email, phone: r.phone }, 'Nouvelle connexion à votre espace assistance', 'Une nouvelle connexion a été ouverte', [`Une connexion vient d’être ouverte avec votre identifiant sur l’espace ${space}. Pour votre sécurité, l’autre appareil ou navigateur a été déconnecté.`, 'Si ce n’est pas vous, prévenez AITECH immédiatement.'], 'infra_security')
    }
    ;(await cookies()).set(COOKIE, r.session, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: SESSION_HOURS * 3600 })
    redirect(slug ? `/assistance/${slug}` : '/assistance')
  }
  if (!target) return { step: 'target', error: true, message: slug ? 'Saisissez votre adresse e-mail professionnelle.' : 'Saisissez votre numéro WhatsApp.' }
  const r = await rpc<{ ok: boolean; sent?: boolean; error?: string; client?: string | null; code?: string; channel?: string; target?: string; name?: string; phone?: string | null; email?: string | null }>('infra_otp_request', { p_slug: slug, p_target: target })
  if (!r) return { step: 'target', error: true, message: 'Le service est momentanément indisponible. Réessayez dans un instant.' }
  if (!r.ok) {
    if (r.error === 'domaine' || r.error === 'contact' || r.error === 'trop') {
      await refused(slug, r.client, r.error, r.target ?? target, r.error === 'domaine' ? 'adresse hors du nom de domaine de l’entreprise' : r.error === 'contact' ? 'adresse non autorisée pour cette entreprise' : 'trop de demandes de code')
    }
    if (r.error === 'domaine' || r.error === 'contact') {
      const b = await rpc<Brand>('infra_client_brand', { p_slug: slug })
      return { step: 'target', error: true, message: r.error === 'domaine' ? `Adresse refusée : « ${target} » ne fait pas partie de l’entreprise${b?.name ? ` ${b.name}` : ''}${b?.domain ? ` (adresses en @${b.domain})` : ''}. Aucun code n’a été envoyé.` : 'Adresse refusée : elle n’est pas autorisée pour cette entreprise. Aucun code n’a été envoyé.' }
    }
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
  await getKinds()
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
    admin: { wa: false, subject: `Nouveau ticket ${r.number}`, lines: [`${ticketPath({ kind, option_label: r.option, suboption_label: r.suboption })} · ${s.client?.name ?? 'Particulier'}`, `${r.name} : ${clean(f.get('subject'), 120)}`, 'À assigner dans Infogérance.'] },
  })
  tellTeam(`Nouveau ticket ${r.number} (${s.client?.name ?? 'Particulier'}) : ${clean(f.get('subject'), 120)}. Priorité ${clean(f.get('priority'), 12) || 'normale'}.`, 'infra_new_team', `${SITE_URL}/admin/infogerance/${r.id}`)
  tell({ name: r.name ?? 'client', phone: s.phone, email: s.email }, `Demande ${r.number} reçue`, `Votre demande ${r.number} est enregistrée`, [`Nous avons bien reçu votre demande « ${clean(f.get('subject'), 120)} ».`, 'Un technicien va la prendre en charge. Vous serez prévenu à chaque étape.'], 'infra_client_new', { label: 'Suivre ma demande', url: link }, { facts: [['Référence', r.number ?? ''], ['Type', ticketPath({ kind, option_label: r.option, suboption_label: r.suboption })], ['Sujet', clean(f.get('subject'), 120)]] })
  revalidatePath('/assistance', 'layout')
  redirect(`/assistance/ticket/${r.id}?ok=1`)
}

export async function addComment(_: TicketState, f: FormData): Promise<TicketState> {
  const t = await sessionToken()
  if (!t) return { message: 'Votre session a expiré. Reconnectez-vous.' }
  const id = clean(f.get('id'), 40)
  const files = parseFiles(f.get('files'), id)
  const r = await rpc<{ ok: boolean; error?: string; number?: string; subject?: string; assigned_to?: string | null }>('infra_comment_add_v2', { p_session: t, p_id: id, p_body: clean(f.get('body'), 3000), p_files: files })
  if (!r?.ok) return { message: r?.error === 'cloture' ? 'Cette demande est clôturée. Créez une nouvelle demande si besoin.' : 'Écrivez un message ou joignez un fichier.' }
  const pj = files.length ? `${files.length} pièce${files.length > 1 ? 's' : ''} jointe${files.length > 1 ? 's' : ''}` : ''
  if (r.assigned_to) {
    const tech = await rpc<{ name: string; email: string | null; phone: string | null }>('infra_staff_contact', { p_user: r.assigned_to })
    if (tech) tell({ ...tech, phone: null }, `Réponse du client sur ${r.number}`, `Le client a répondu sur ${r.number}`, [`Ticket ${r.number} : ${r.subject}`, clean(f.get('body'), 300), ...(pj ? [pj] : [])], 'infra_tech_reply', { label: 'Répondre au client', url: `${SITE_URL}/admin/infogerance/${id}` }, { facts: [['Ticket', r.number ?? ''], ['Sujet', r.subject ?? '']] })
  } else notify({ event: 'infra_reply', admin: { wa: false, subject: `Réponse client sur ${r.number}`, lines: [`${r.subject}`, clean(f.get('body'), 300), ...(pj ? [pj] : [])] } })
  tellTeam(`Nouveau message du client sur le ticket ${r.number} : ${clean(f.get('body'), 200) || pj}`, 'infra_reply_team', `${SITE_URL}/admin/infogerance/${id}`)
  revalidatePath(`/assistance/ticket/${id}`)
  return { ok: true, message: 'Message envoyé.' }
}
