'use server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { sessionClient } from '@/lib/supabase'
import { KINDS, PRIORITIES, RESERVED_SLUGS, STATUS, tell } from '@/lib/infra'
import { requireInfra, TICKET_COLS, type AdminTicket, type Tech } from '@/lib/infra-admin'
import { SITE_URL } from '@/lib/site'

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
const portal = (slug?: string | null) => `${SITE_URL}/assistance${slug ? `/${slug}` : ''}`
const toClient = (t: AdminTicket & { infra_clients: { slug: string } | null }, subject: string, lines: string[], event: string) =>
  tell({ name: t.requester_name, email: t.requester_email, phone: t.requester_phone }, subject, subject, lines, event, { label: 'Voir ma demande', url: portal(t.infra_clients?.slug) })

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
  await db.from('infra_events').insert({ ticket_id: id, kind: 'assignation', side: 'equipe', author: 'Équipe', body: `Assigné à ${tech.full_name}${clean(f.get('note'), 500) ? ` : ${clean(f.get('note'), 500)}` : ''}`, internal: true })
  const note = clean(f.get('note'), 500)
  tell({ name: tech.full_name, email: tech.email, phone: tech.phone }, `Ticket ${t.number} à traiter`, `Un ticket vous est assigné : ${t.number}`, [`${KINDS[t.kind]} · priorité ${PRIORITIES[t.priority].toLowerCase()} · ${t.infra_clients?.name ?? 'Particulier'}`, `${t.subject}`, `Contact : ${t.requester_name}${t.requester_phone ? ` (${t.requester_phone})` : ''}`, ...(note ? [`Consigne : ${note}`] : [])], 'infra_assign', { label: 'Ouvrir le ticket', url: `${SITE_URL}/admin/infogerance/${id}` })
  if (t.status === 'ouvert') toClient(t, `Votre demande ${t.number} est prise en charge`, [`Votre demande « ${t.subject} » est confiée à ${tech.full_name}.`, 'Vous serez prévenu à chaque étape.'], 'infra_client_assign')
  revalidatePath('/admin/infogerance')
  return done(to, `Ticket assigné à ${tech.full_name}. Il a été prévenu par WhatsApp et e-mail.`)
}

export async function changeStatus(f: FormData) {
  await requireInfra()
  const id = clean(f.get('id'), 40), to = `/admin/infogerance/${id}`
  const status = clean(f.get('status'), 20)
  const note = clean(f.get('note'), 2000)
  if (!STATUS[status]) return done(to, 'Statut invalide.', true)
  const { db, t } = await load(id)
  if (!t) return done('/admin/infogerance', 'Ticket introuvable.', true)
  if (status !== 'ouvert' && status !== 'assigne' && !t.assigned_to) return done(to, 'Assignez d’abord le ticket à un technicien.', true)
  if (status === 'resolu' && !note && !t.resolution) return done(to, 'Décrivez la solution apportée pour marquer le ticket résolu.', true)
  if (status === 'cloture' && !t.resolution && !note) return done(to, 'Décrivez la solution apportée avant de clôturer.', true)
  const now = new Date().toISOString()
  const patch: Record<string, unknown> = { status, updated_at: now }
  if (status === 'resolu' || status === 'cloture') { if (note) patch.resolution = note; if (!t.resolved_at) patch.resolved_at = now }
  if (status === 'cloture') patch.closed_at = now
  if (status === 'en_cours' || status === 'en_attente') { if (!t.first_response_at) patch.first_response_at = now }
  if (status === 'en_cours' || status === 'ouvert' || status === 'assigne') { patch.resolved_at = null; patch.closed_at = null }
  const { error } = await db.from('infra_tickets').update(patch).eq('id', id)
  if (error) return done(to, 'Modification impossible.', true)
  const publicNote = status === 'resolu' || status === 'cloture' ? '' : note
  await db.from('infra_events').insert({ ticket_id: id, kind: 'statut', side: 'equipe', author: 'AITECH', body: `Statut : ${STATUS[status]}${publicNote ? ` — ${publicNote}` : ''}`, internal: false })
  if (status === 'resolu' || status === 'cloture') await db.from('infra_events').insert({ ticket_id: id, kind: 'message', side: 'equipe', author: 'AITECH', body: `Solution : ${note || t.resolution}`, internal: false })
  const label: Record<string, string> = { en_cours: 'est en cours de traitement', en_attente: 'attend votre retour', resolu: 'est résolue', cloture: 'est clôturée', assigne: 'est assignée', ouvert: 'est rouverte' }
  toClient(t, `Votre demande ${t.number} ${label[status] ?? ''}`.trim(), [`« ${t.subject} »`, ...(note ? [status === 'resolu' || status === 'cloture' ? `Solution : ${note}` : note] : [])], `infra_client_${status}`)
  revalidatePath('/admin/infogerance')
  return done(to, `Statut : ${STATUS[status]}. Le client a été prévenu.`)
}

export async function replyTicket(f: FormData) {
  await requireInfra()
  const id = clean(f.get('id'), 40), to = `/admin/infogerance/${id}`
  const body = clean(f.get('body'), 3000)
  const internal = f.get('internal') === 'on'
  if (body.length < 2) return done(to, 'Écrivez votre message.', true)
  const { db, t } = await load(id)
  if (!t) return done('/admin/infogerance', 'Ticket introuvable.', true)
  const { error } = await db.from('infra_events').insert({ ticket_id: id, kind: internal ? 'note' : 'message', side: 'equipe', author: 'AITECH', body, internal })
  if (error) return done(to, 'Message non enregistré.', true)
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (!internal && !t.first_response_at) patch.first_response_at = new Date().toISOString()
  await db.from('infra_tickets').update(patch).eq('id', id)
  if (!internal) toClient(t, `Nouveau message sur votre demande ${t.number}`, [`« ${t.subject} »`, body.slice(0, 400)], 'infra_client_reply')
  return done(to, internal ? 'Note interne ajoutée (invisible pour le client).' : 'Message envoyé au client.')
}

export async function createStaffTicket(f: FormData) {
  const { admin } = await requireInfra()
  if (!admin) return done('/admin/infogerance', 'Réservé au responsable.', true)
  const db = (await sessionClient())!
  const kind = clean(f.get('kind'), 30), priority = clean(f.get('priority'), 12) || 'normale'
  const subject = clean(f.get('subject'), 200), description = clean(f.get('description'), 5000)
  const clientId = clean(f.get('client_id'), 40) || null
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
  let slug = clean(f.get('slug'), 60).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '')
  if (!slug && domain) slug = domain.replace(/^www\./, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  if (!name || slug.length < 2) return done(to, 'Indiquez le nom de l’entreprise et son nom de domaine (ou un nom de lien).', true)
  if (RESERVED_SLUGS.includes(slug)) return done(to, 'Ce nom de lien est réservé. Choisissez-en un autre.', true)
  const row = { name, domain: domain || null, slug, logo_url: clean(f.get('logo_url'), 500) || null, notes: clean(f.get('notes'), 1000) || null }
  const { error } = id ? await db.from('infra_clients').update(row).eq('id', id) : await db.from('infra_clients').insert(row)
  if (error) return done(to, error.code === '23505' ? 'Ce nom de lien existe déjà pour une autre entreprise.' : 'Enregistrement impossible.', true)
  return done(to, id ? 'Entreprise mise à jour.' : `Entreprise créée. Lien d’accès : ${portal(slug)}`)
}

export async function toggleClient(f: FormData) {
  const { admin } = await requireInfra()
  if (!admin) return done('/admin/infogerance/clients', 'Réservé au responsable.', true)
  const db = (await sessionClient())!
  await db.from('infra_clients').update({ active: f.get('active') === '1' }).eq('id', clean(f.get('id'), 40))
  return done('/admin/infogerance/clients', f.get('active') === '1' ? 'Lien réactivé.' : 'Lien désactivé : plus aucune connexion possible.')
}

export async function addContact(f: FormData) {
  const { admin } = await requireInfra()
  const to = '/admin/infogerance/clients'
  if (!admin) return done(to, 'Réservé au responsable.', true)
  const db = (await sessionClient())!
  const name = clean(f.get('name'), 120), phone = clean(f.get('phone'), 40), email = clean(f.get('email'), 160)
  if (!name || (!phone && !email)) return done(to, 'Indiquez le nom et au moins un numéro WhatsApp ou un e-mail.', true)
  const { error } = await db.from('infra_contacts').insert({ client_id: clean(f.get('client_id'), 40), name, phone: phone || null, email: email || null })
  return error ? done(to, 'Contact non ajouté.', true) : done(to, `${name} peut maintenant se connecter par code.`)
}

export async function toggleContact(f: FormData) {
  const { admin } = await requireInfra()
  if (!admin) return done('/admin/infogerance/clients', 'Réservé au responsable.', true)
  const db = (await sessionClient())!
  await db.from('infra_contacts').update({ active: f.get('active') === '1' }).eq('id', clean(f.get('id'), 40))
  return done('/admin/infogerance/clients', f.get('active') === '1' ? 'Contact réactivé.' : 'Contact désactivé : il ne peut plus se connecter.')
}
