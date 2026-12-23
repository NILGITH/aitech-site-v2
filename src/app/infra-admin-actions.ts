'use server'
import { parseFiles } from '@/lib/infra-files'
import { redirect } from 'next/navigation'
import { randomInt } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { sessionClient } from '@/lib/supabase'
import { KINDS, PRIORITIES, STATUS, getKinds, tell, ticketPath } from '@/lib/infra'
import { requireInfra, TICKET_COLS, type AdminTicket, type Tech } from '@/lib/infra-admin'
import { SITE_URL, ADMIN_URL } from '@/lib/site'

const clean = (v: FormDataEntryValue | null, max = 300) => String(v ?? '').trim().slice(0, max)
const done = (to: string, msg: string, err = false): never => {
  const sep = to.includes('?') ? '&' : '?'
  redirect(`${to}${sep}${err ? 'err' : 'ok'}=${encodeURIComponent(msg)}`)
}

async function load(id: string) {
  const db = (await sessionClient())!
  const { data } = await db.from('infra_tickets').select(`${TICKET_COLS}, infra_clients(slug, name)`).eq('id', id).maybeSingle()
  return { db, t: data as (AdminTicket & { infra_clients: { slug: string; name: string } | null }) | null }
}
/** Lien long et impossible à deviner : nom de l'entreprise (24 caractères au plus) + 14 caractères aléatoires. */
const ALPHA = 'abcdefghjkmnpqrstuvwxyz23456789'
const newSlug = (base: string) => `${base.slice(0, 24).replace(/-+$/g, '') || 'espace'}-${Array.from({ length: 14 }, () => ALPHA[randomInt(ALPHA.length)]).join('')}`
const baseOf = (s: string) => s.toLowerCase().replace(/^www\./, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
const portal = (slug?: string | null) => `${SITE_URL}/assistance${slug ? `/${slug}` : ''}`
const toClient = (t: AdminTicket & { infra_clients: { slug: string } | null }, subject: string, lines: string[], event: string) =>
  tell({ name: t.requester_name, email: t.requester_email, phone: t.requester_phone }, subject, subject, lines, event, { label: 'Ouvrir la conversation', url: portal(t.infra_clients?.slug) }, { facts: [['Référence', t.number], ['Sujet', t.subject]] })

export async function assignTicket(f: FormData) {
  const { admin } = await requireInfra()
  const id = clean(f.get('id'), 40), to = `/admin/infogerance/${id}`
  if (!admin) return done(to, 'Seul le responsable peut assigner un ticket.', true)
  const techId = clean(f.get('tech'), 40)
  const { db, t } = await load(id)
  if (!t) return done('/admin/infogerance', 'Ticket introuvable.', true)
  const { data: techs } = await db.rpc('infra_techs')
  const tech = ((techs ?? []) as Tech[]).find((x) => x.user_id === techId)
  if (!tech) return done(to, 'Choisissez un technicien.', true)
  const status = t.status === 'ouvert' ? 'assigne' : t.status
  const { error } = await db.from('infra_tickets').update({ assigned_to: tech.user_id, assigned_at: new Date().toISOString(), status, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) return done(to, 'Assignation impossible.', true)
  await db.rpc('infra_sync_tasks', { p_ticket: id })
  await db.from('infra_events').insert({ ticket_id: id, kind: 'assignation', side: 'equipe', author: 'Équipe', body: `Assigné à ${tech.full_name}${clean(f.get('note'), 500) ? ` : ${clean(f.get('note'), 500)}` : ''}`, internal: true })
  const note = clean(f.get('note'), 500)
  tell({ name: tech.full_name, email: tech.email, phone: tech.phone }, `Ticket ${t.number} à traiter`, `Un ticket vous est assigné : ${t.number}`, [`${ticketPath(t)} · priorité ${PRIORITIES[t.priority].toLowerCase()} · ${t.infra_clients?.name ?? 'Particulier'}`, `${t.subject}`, `Contact : ${t.requester_name}${t.requester_phone ? ` (${t.requester_phone})` : ''}`, ...(note ? [`Consigne : ${note}`] : [])], 'infra_assign', { label: 'Ouvrir le ticket', url: `${ADMIN_URL}/admin/infogerance/${id}` }, { wa: 'always', facts: [['Ticket', t.number], ['Type', ticketPath(t)], ['Priorité', PRIORITIES[t.priority]], ['Client', t.infra_clients?.name ?? 'Particulier'], ['Contact', `${t.requester_name}${t.requester_phone ? ` · ${t.requester_phone}` : ''}`]] })
  if (t.status === 'ouvert') toClient(t, `Votre demande ${t.number} est prise en charge`, [`Votre demande « ${t.subject} » est confiée à ${tech.full_name}.`, 'Vous serez prévenu à chaque étape.'], 'infra_client_assign')
  revalidatePath('/admin/infogerance')
  return done(to, `Ticket assigné à ${tech.full_name}. Il a été prévenu par WhatsApp et e-mail, et la tâche est dans son espace de travail.`)
}

export async function changeStatus(f: FormData) {
  await requireInfra()
  const id = clean(f.get('id'), 40), to = `/admin/infogerance/${id}`
  const status = clean(f.get('status'), 20)
  const note = clean(f.get('note'), 2000)
  if (!STATUS[status] && status !== 'archive') return done(to, 'Statut invalide.', true)
  const { db, t } = await load(id)
  if (!t) return done('/admin/infogerance', 'Ticket introuvable.', true)
  if (t.archived_at) return done(to, 'Ce ticket est archivé : il ne peut plus être modifié.', true)
  // Après la clôture, le seul statut possible est « Archivé ».
  if (t.status === 'cloture' && status !== 'archive') return done(to, 'Le ticket est clôturé : il ne peut plus qu’être archivé.', true)
  if (status === 'archive') {
    if (t.status !== 'cloture') return done(to, 'Clôturez le ticket avant de l’archiver.', true)
    await db.from('infra_tickets').update({ archived_at: new Date().toISOString() }).eq('id', id)
    revalidatePath('/admin/infogerance')
    return done(to, 'Ticket archivé. Il reste consultable dans le rapport.')
  }
  if (status !== 'ouvert' && status !== 'assigne' && !t.assigned_to) return done(to, 'Assignez d’abord le ticket à un technicien.', true)
  if (status === 'resolu' && !note && !t.resolution) return done(to, 'Décrivez la solution apportée pour marquer le ticket résolu.', true)
  if (status === 'cloture' && !t.resolution && !note) return done(to, 'Décrivez la solution apportée avant de clôturer.', true)
  const now = new Date().toISOString()
  const patch: Record<string, unknown> = { status, updated_at: now }
  if (status === 'resolu' || status === 'cloture') { if (note) patch.resolution = note; if (!t.resolved_at) patch.resolved_at = now }
  if (status === 'cloture') patch.closed_at = now
  if (status === 'en_cours' || status === 'en_attente') { if (!t.first_response_at) patch.first_response_at = now }
  if (status === 'en_cours' || status === 'ouvert' || status === 'assigne') { patch.resolved_at = null; patch.closed_at = null }
  if (!t.assigned_to) await db.rpc('infra_claim', { p_ticket: id })
  const { error } = await db.from('infra_tickets').update(patch).eq('id', id)
  if (error) return done(to, 'Modification impossible.', true)
  await db.rpc('infra_sync_tasks', { p_ticket: id })
  const publicNote = status === 'resolu' || status === 'cloture' ? '' : note
  await db.from('infra_events').insert({ ticket_id: id, kind: 'statut', side: 'equipe', author: 'AITECH', body: `Statut : ${STATUS[status]}${publicNote ? ` — ${publicNote}` : ''}`, internal: false })
  if (status === 'resolu' || status === 'cloture') await db.from('infra_events').insert({ ticket_id: id, kind: 'message', side: 'equipe', author: 'AITECH', body: `Solution : ${note || t.resolution}`, internal: false })
  const label: Record<string, string> = { en_cours: 'est en cours de traitement', en_attente: 'attend votre retour', resolu: 'est résolue', cloture: 'est clôturée', assigne: 'est assignée', ouvert: 'est rouverte' }
  toClient(t, `Votre demande ${t.number} ${label[status] ?? ''}`.trim(), [`« ${t.subject} »`, ...(note ? [status === 'resolu' || status === 'cloture' ? `Solution : ${note}` : note] : [])], `infra_client_${status}`)
  revalidatePath('/admin/infogerance')
  return done(to, `Statut : ${STATUS[status]}. Le client a été prévenu.`)
}

export type ChatState = { ok?: boolean; message?: string }

/** Message du technicien dans la conversation du ticket (ou note interne). Pas de rechargement de page. */
export async function replyTicket(_: ChatState, f: FormData): Promise<ChatState> {
  await requireInfra()
  const id = clean(f.get('id'), 40)
  const body = clean(f.get('body'), 3000)
  const internal = f.get('internal') === 'on'
  const files = parseFiles(f.get('files'), id)
  if (body.length < 2 && !files.length) return { message: 'Écrivez votre message ou joignez un fichier.' }
  const { db, t } = await load(id)
  if (!t) return { message: 'Ticket introuvable.' }
  if (t.status === 'cloture') return { message: 'La conversation est clôturée.' }
  if (!t.assigned_to) await db.rpc('infra_claim', { p_ticket: id })
  const { error } = await db.from('infra_events').insert({ ticket_id: id, kind: internal ? 'note' : 'message', side: 'equipe', author: 'AITECH', body, internal, files })
  if (error) return { message: 'Message non enregistré.' }
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (!internal && !t.first_response_at) patch.first_response_at = new Date().toISOString()
  if (!internal && t.status === 'en_attente') patch.status = 'en_cours'
  await db.from('infra_tickets').update(patch).eq('id', id)
  if (!internal) toClient(t, `Nouveau message sur votre demande ${t.number}`, [`« ${t.subject} »`, ...(body ? [body.slice(0, 500)] : []), ...(files.length ? [`${files.length} pièce(s) jointe(s) à consulter dans votre espace.`] : []), 'Répondez directement depuis votre espace : la conversation reste ouverte jusqu\'à la clôture.'], 'infra_client_reply')
  revalidatePath(`/admin/infogerance/${id}`)
  return { ok: true }
}

export async function createStaffTicket(f: FormData) {
  const { admin } = await requireInfra()
  if (!admin) return done('/admin/infogerance', 'Réservé au responsable.', true)
  const db = (await sessionClient())!
  const kind = clean(f.get('kind'), 30), priority = clean(f.get('priority'), 12) || 'normale'
  const subject = clean(f.get('subject'), 200), description = clean(f.get('description'), 5000)
  const clientId = clean(f.get('client_id'), 40) || null
  await getKinds()
  const name = clean(f.get('name'), 120), phone = clean(f.get('phone'), 40), email = clean(f.get('email'), 160)
  if (!KINDS[kind] || !PRIORITIES[priority] || subject.length < 3 || description.length < 3 || !name) return done('/admin/infogerance', 'Renseignez le type, le sujet, la description et le nom du demandeur.', true)
  const { data: number } = await db.rpc('infra_next_number')
  const { data, error } = await db.from('infra_tickets').insert({ number, client_id: clientId, requester_name: name, requester_phone: phone || null, requester_email: email || null, kind, priority, subject, description, source: 'equipe' }).select('id').single()
  if (error || !data) return done('/admin/infogerance', 'Création impossible.', true)
  await db.from('infra_events').insert({ ticket_id: data.id, kind: 'creation', side: 'equipe', author: 'AITECH', body: 'Demande saisie par l’équipe (appel ou visite)' })
  redirect(`/admin/infogerance/${data.id}?ok=${encodeURIComponent('Ticket créé. Vous pouvez l’assigner.')}`)
}

export async function saveClient(f: FormData) {
  const { admin } = await requireInfra()
  const to = '/admin/infogerance/clients'
  if (!admin) return done(to, 'Réservé au responsable.', true)
  const db = (await sessionClient())!
  const id = clean(f.get('id'), 40)
  const name = clean(f.get('name'), 120), domain = clean(f.get('domain'), 120).toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')
  const base = baseOf(domain || name)
  const slug = newSlug(base)
  if (!name) return done(to, 'Indiquez le nom de l’entreprise et son nom de domaine.', true)
  const accent = clean(f.get('accent'), 7)
  const row: Record<string, unknown> = { name, domain: domain || null, logo_url: clean(f.get('logo_url'), 500) || null, notes: clean(f.get('notes'), 1000) || null }
  if (f.has('welcome')) Object.assign(row, { welcome: clean(f.get('welcome'), 400) || null, hours: clean(f.get('hours'), 160) || null, help_text: clean(f.get('help_text'), 400) || null, accent: /^#[0-9a-fA-F]{6}$/.test(accent) ? accent : null })
  if (id) {
    const { error } = await db.from('infra_clients').update(row).eq('id', id)
    if (error) return done(`${to}/${id}`, 'Enregistrement impossible.', true)
    return done(`${to}/${id}?tab=reglages`, 'Entreprise mise à jour.')
  }
  const { data, error } = await db.from('infra_clients').insert({ ...row, slug }).select('id').single()
  if (error || !data) return done(to, 'Enregistrement impossible.', true)
  return done(`${to}/${data.id}?tab=contacts`, 'Entreprise créée avec son lien personnel. Renseignez son nom de domaine, puis envoyez le lien à ses contacts.')
}

export async function toggleClient(f: FormData) {
  const { admin } = await requireInfra()
  if (!admin) return done('/admin/infogerance/clients', 'Réservé au responsable.', true)
  const db = (await sessionClient())!
  const cid = clean(f.get('id'), 40)
  const on = f.get('active') === '1'
  await db.from('infra_clients').update(on ? { active: true, archived_at: null } : { active: false }).eq('id', cid)
  if (!on) await db.rpc('infra_client_reset', { p_client: cid })
  return done(`/admin/infogerance/clients/${cid}`, f.get('active') === '1' ? 'Lien réactivé.' : 'Lien désactivé : plus aucune connexion possible.')
}

export async function addContact(f: FormData) {
  const { admin } = await requireInfra()
  const to = '/admin/infogerance/clients'
  if (!admin) return done(to, 'Réservé au responsable.', true)
  const db = (await sessionClient())!
  const name = clean(f.get('name'), 120), phone = clean(f.get('phone'), 40), email = clean(f.get('email'), 160)
  if (!name || (!phone && !email)) return done(to, 'Indiquez le nom et au moins un numéro WhatsApp ou un e-mail.', true)
  const cid = clean(f.get('client_id'), 40)
  const { error } = await db.from('infra_contacts').insert({ client_id: cid, name, phone: phone || null, email: email || null })
  return error ? done(`${to}/${cid}?tab=contacts`, 'Contact non ajouté.', true) : done(`${to}/${cid}?tab=contacts`, `${name} peut maintenant se connecter par code.`)
}

export async function updateContact(f: FormData) {
  const { admin } = await requireInfra()
  const cid = clean(f.get('client_id'), 40), to = `/admin/infogerance/clients/${cid}?tab=contacts`
  if (!admin) return done('/admin/infogerance/clients', 'Réservé au responsable.', true)
  const name = clean(f.get('name'), 120), phone = clean(f.get('phone'), 40), email = clean(f.get('email'), 160)
  if (!name || (!phone && !email)) return done(to, 'Indiquez le nom et au moins un numéro WhatsApp ou un e-mail.', true)
  const db = (await sessionClient())!
  const { error } = await db.from('infra_contacts').update({ name, phone: phone || null, email: email || null }).eq('id', clean(f.get('id'), 40)).eq('client_id', cid)
  return done(to, error ? 'Modification impossible.' : `${name} : coordonnées mises à jour.`, !!error)
}

export async function deleteContact(f: FormData) {
  const { admin } = await requireInfra()
  const cid = clean(f.get('client_id'), 40), to = `/admin/infogerance/clients/${cid}?tab=contacts`
  if (!admin) return done('/admin/infogerance/clients', 'Réservé au responsable.', true)
  const db = (await sessionClient())!
  const { error } = await db.from('infra_contacts').delete().eq('id', clean(f.get('id'), 40)).eq('client_id', cid)
  return done(to, error ? 'Suppression impossible.' : 'Contact supprimé : il ne peut plus se connecter.', !!error)
}

export async function toggleContact(f: FormData) {
  const { admin } = await requireInfra()
  if (!admin) return done('/admin/infogerance/clients', 'Réservé au responsable.', true)
  const db = (await sessionClient())!
  const cid = clean(f.get('client_id'), 40)
  await db.from('infra_contacts').update({ active: f.get('active') === '1' }).eq('id', clean(f.get('id'), 40))
  return done(`/admin/infogerance/clients/${cid}?tab=contacts`, f.get('active') === '1' ? 'Contact réactivé.' : 'Contact désactivé : il ne peut plus se connecter.')
}

/** Envoie le lien d'accès de l'entreprise à ses contacts autorisés (e-mail d'abord, WhatsApp à défaut). */
export async function sendClientLink(f: FormData) {
  const { admin } = await requireInfra()
  const cid = clean(f.get('id'), 40), to = `/admin/infogerance/clients/${cid}`
  if (!admin) return done(to, 'Réservé au responsable.', true)
  const db = (await sessionClient())!
  const { data: c } = await db.from('infra_clients').select('name, slug, active').eq('id', cid).maybeSingle()
  if (!c) return done('/admin/infogerance/clients', 'Entreprise introuvable.', true)
  if (!c.active) return done(to, 'Le lien est désactivé : réactivez-le avant de l’envoyer.', true)
  const picked = f.getAll('contact').map((x) => clean(x, 40)).filter(Boolean)
  const via = ['email', 'whatsapp', 'both'].includes(String(f.get('via'))) ? String(f.get('via')) : 'auto'
  let q = db.from('infra_contacts').select('name, phone, email').eq('client_id', cid).eq('active', true)
  if (picked.length) q = q.in('id', picked)
  const { data: found } = await q
  if (f.get('chosen') === '1' && !picked.length) return done(`${to}?tab=contacts`, 'Cochez au moins un contact.', true)
  // Canal choisi : e-mail seul, WhatsApp seul, ou les deux ; sans choix, e-mail d'abord et WhatsApp à défaut.
  const contacts = (found ?? []).map((k) => via === 'email' ? { ...k, phone: null } : via === 'whatsapp' ? { ...k, email: null } : k).filter((k) => k.email || k.phone)
  if (!contacts.length) return done(`${to}?tab=contacts`, picked.length ? 'Les contacts cochés n’ont pas de coordonnée pour ce canal.' : 'Ajoutez d’abord au moins un contact autorisé.', true)
  const url = portal(c.slug)
  for (const k of contacts) {
    tell({ name: k.name, email: k.email, phone: k.phone }, 'Votre espace assistance AITECH', 'Votre espace assistance est prêt', [`Voici l’espace dédié à ${c.name} pour demander de l’assistance, de la maintenance ou le dépannage de vos équipements, y compris la vidéosurveillance.`, 'Pour vous connecter, saisissez votre adresse e-mail professionnelle : vous recevez un code à 6 chiffres par e-mail. Ce lien est personnel à votre entreprise ; ne le partagez qu’avec vos collègues.'], 'infra_link', { label: 'Ouvrir mon espace assistance', url }, { facts: [['Entreprise', c.name], ['Votre lien', url]], ...(via === 'both' ? { wa: 'always' as const } : {}) })
  }
  return done(`${to}${picked.length ? '?tab=contacts' : ''}`, `Lien envoyé à ${contacts.length} contact${contacts.length > 1 ? 's' : ''}.`)
}

/** Nouveau lien : l'ancien cesse de fonctionner et toutes les connexions en cours sont coupées. */
export async function regenerateLink(f: FormData) {
  const { admin } = await requireInfra()
  const cid = clean(f.get('id'), 40), to = `/admin/infogerance/clients/${cid}`
  if (!admin) return done('/admin/infogerance/clients', 'Réservé au responsable.', true)
  if (f.get('confirm') !== 'on') return done(`${to}?tab=reglages`, 'Cochez la case de confirmation pour générer un nouveau lien.', true)
  const db = (await sessionClient())!
  const { data: c } = await db.from('infra_clients').select('name, domain').eq('id', cid).maybeSingle()
  if (!c) return done('/admin/infogerance/clients', 'Entreprise introuvable.', true)
  const { error } = await db.from('infra_clients').update({ slug: newSlug(baseOf(c.domain || c.name)) }).eq('id', cid)
  if (error) return done(`${to}?tab=reglages`, 'Nouveau lien impossible à générer. Réessayez.', true)
  await db.rpc('infra_client_reset', { p_client: cid })
  revalidatePath('/assistance', 'layout')
  return done(to, 'Nouveau lien généré. L’ancien ne fonctionne plus : envoyez le nouveau aux contacts.')
}

export async function archiveClient(f: FormData) {
  const { admin } = await requireInfra()
  const cid = clean(f.get('id'), 40), to = `/admin/infogerance/clients/${cid}`
  if (!admin) return done('/admin/infogerance/clients', 'Réservé au responsable.', true)
  const db = (await sessionClient())!
  const restore = f.get('restore') === '1'
  await db.from('infra_clients').update(restore ? { archived_at: null, active: true } : { archived_at: new Date().toISOString(), active: false }).eq('id', cid)
  if (!restore) await db.rpc('infra_client_reset', { p_client: cid })
  revalidatePath('/assistance', 'layout')
  return done(restore ? to : '/admin/infogerance/clients', restore ? 'Entreprise restaurée, son lien fonctionne de nouveau.' : 'Entreprise archivée : son lien est coupé, ses tickets sont conservés.')
}

export async function deleteClient(f: FormData) {
  const { admin } = await requireInfra()
  const cid = clean(f.get('id'), 40), to = `/admin/infogerance/clients/${cid}`
  if (!admin) return done('/admin/infogerance/clients', 'Réservé au responsable.', true)
  const db = (await sessionClient())!
  const { data: c } = await db.from('infra_clients').select('name').eq('id', cid).maybeSingle()
  if (!c) return done('/admin/infogerance/clients', 'Entreprise introuvable.', true)
  if (clean(f.get('confirm_name'), 120).toLowerCase() !== c.name.toLowerCase()) return done(`${to}?tab=reglages`, 'Saisissez exactement le nom de l’entreprise pour confirmer la suppression.', true)
  const { data } = await db.rpc('infra_client_delete', { p_client: cid })
  const r = data as { ok?: boolean; error?: string; n?: number } | null
  if (!r?.ok) return done(`${to}?tab=reglages`, r?.error === 'tickets' ? `Suppression impossible : ${r.n} ticket(s) sont rattachés à cette entreprise. Archivez-la pour conserver l’historique.` : 'Suppression impossible.', true)
  revalidatePath('/assistance', 'layout')
  return done('/admin/infogerance/clients', `Entreprise « ${c.name} » supprimée définitivement.`)
}

export async function ticketToTask(f: FormData) {
  const { admin } = await requireInfra()
  const id = clean(f.get('id'), 40), to = `/admin/infogerance/${id}`
  const { db, t } = await load(id)
  if (!t) return done('/admin/infogerance', 'Ticket introuvable.', true)
  const day = clean(f.get('day'), 10), due = clean(f.get('due'), 10)
  const ok = (v: string) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v)
  if (!ok(day) || !ok(due)) return done(to, 'Date invalide.', true)
  const who = admin ? clean(f.get('who'), 40) : ''
  const { data, error } = await db.rpc('infra_ticket_task', { p_ticket: id, p_user: /^[0-9a-f-]{36}$/i.test(who) ? who : null, p_day: day || null, p_due: due || null })
  const msg: Record<string, string> = { clos: 'Ce ticket est déjà résolu ou clôturé.', personne: 'Cette personne n’a pas d’espace de travail.', date: 'Date trop lointaine.', ticket: 'Ticket introuvable.' }
  if (error || !['ok', 'maj'].includes(String(data))) return done(to, msg[String(data)] ?? 'Conversion impossible.', true)
  revalidatePath('/equipe')
  return done(to, data === 'maj' ? 'La tâche existait déjà : ses dates sont mises à jour.' : 'Ticket converti en tâche. Elle apparaît dans l’agenda de « Mon espace ».')
}
