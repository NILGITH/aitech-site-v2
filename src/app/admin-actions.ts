'use server'
import { str, requireAdmin } from '@/lib/action-helpers'
import { revalidatePath } from 'next/cache'
import { TABLES } from '@/lib/tables'
import { permForTable } from '@/lib/access'
// ---------- Messagerie WhatsApp (Kapso)
export type InboxState = { ok: boolean; error?: string; conversations?: import('@/lib/kapso').Conversation[]; messages?: import('@/lib/kapso').Message[] }

type WaRow = { id: string; phone: string; name: string | null; direction: 'inbound' | 'outbound'; type: string; body: string | null; status: string | null; at: string }
const digits = (p: string) => p.replace(/\D/g, '')

export async function inboxConversations(): Promise<InboxState> {
  const db = await requireAdmin('messagerie.whatsapp.voir')
  const { listConversations } = await import('@/lib/kapso')
  let convs: import('@/lib/kapso').Conversation[] = [], kapsoErr: string | null = null
  try { convs = await listConversations(60) } catch (e) { kapsoErr = (e as Error).message === 'not_configured' ? 'not_configured' : 'Impossible de joindre Kapso pour le moment.' }
  // Messages reçus directement de Meta (webhook du site) : fusionnés par numéro avec ceux de Kapso.
  const { data, error } = await db.from('wa_messages').select('*').order('at', { ascending: false }).limit(1000)
  if (kapsoErr && error) return { ok: false, error: kapsoErr }
  const byPhone = new Map(convs.map((c) => [digits(c.phone), c]))
  for (const m of (data ?? []) as WaRow[]) {
    const k = digits(m.phone)
    let c = byPhone.get(k)
    if (!c) {
      c = { id: `db:${k}`, phone: k, name: null, lastAt: m.at, status: 'active', lastText: null, lastType: null, lastInboundAt: null, lastOutboundAt: null, count: 0 }
      byPhone.set(k, c); convs.push(c)
    }
    if (!c.name && m.name) c.name = m.name
    if (m.at > c.lastAt || !c.lastText) { c.lastAt = m.at > c.lastAt ? m.at : c.lastAt; c.lastText = m.body; c.lastType = m.type } // lignes triées du plus récent au plus ancien
    if (m.direction === 'inbound' && (!c.lastInboundAt || m.at > c.lastInboundAt)) c.lastInboundAt = m.at
    if (m.direction === 'outbound' && (!c.lastOutboundAt || m.at > c.lastOutboundAt)) c.lastOutboundAt = m.at
    if (c.id.startsWith('db:')) c.count++
  }
  convs.sort((a, b) => (a.lastAt < b.lastAt ? 1 : -1))
  return { ok: true, conversations: convs }
}

export async function inboxThread(conversationId: string, phone = ''): Promise<InboxState> {
  const db = await requireAdmin('messagerie.whatsapp.voir')
  const { listMessages, markRead } = await import('@/lib/kapso')
  let messages: import('@/lib/kapso').Message[] = []
  if (!conversationId.startsWith('db:')) {
    try { messages = await listMessages(conversationId, 100) } catch { /* Kapso indisponible : on montre au moins les messages reçus par le site */ }
  }
  const k = digits(phone || conversationId.replace(/^db:/, ''))
  if (k) {
    const { data } = await db.from('wa_messages').select('*').like('phone', `%${k.slice(-8)}`).order('at', { ascending: true }).limit(300)
    const seen = new Set(messages.map((m) => m.id))
    for (const r of (data ?? []) as WaRow[]) if (!seen.has(r.id) && digits(r.phone) === k) messages.push({ id: r.id, at: r.at, direction: r.direction, status: r.status, type: r.type, text: r.body, mediaUrl: null, fileName: null })
    messages.sort((a, b) => (a.at < b.at ? -1 : 1))
  }
  const lastIn = [...messages].reverse().find((m) => m.direction === 'inbound')
  if (lastIn && lastIn.status !== 'read' && lastIn.id.startsWith('wamid')) await markRead(lastIn.id)
  return { ok: true, messages }
}

/** Répond à un client. Mode « texte » dans les 24 h, sinon modèle approuvé. */
export async function inboxReply(phone: string, name: string, text: string, mode: 'text' | 'template'): Promise<{ ok: boolean; message?: string }> {
  const db = await requireAdmin('messagerie.whatsapp.repondre')
  const body = text.trim()
  if (!body || !/\d{8,}/.test(phone.replace(/\D/g, ''))) return { ok: false, message: 'Message vide ou numéro invalide.' }
  if (body.length > 4000) return { ok: false, message: 'Message trop long (4 000 caractères maximum).' }
  const { sendText, sendTemplate } = await import('@/lib/kapso')
  try {
    const res = (mode === 'template' ? await sendTemplate(phone, name || 'client', body) : await sendText(phone, body)) as { messages?: { id: string }[] }
    const id = res?.messages?.[0]?.id
    if (id) await db.from('wa_messages').insert({ id, phone: digits(phone), name: name || null, direction: 'outbound', type: mode === 'template' ? 'template' : 'text', body, status: 'sent' })
    return { ok: true }
  } catch (e) {
    const b = JSON.stringify((e as { body?: unknown }).body ?? '')
    if (/131047|24 hour|re-engagement/i.test(b)) return { ok: false, message: 'Plus de 24 h depuis le dernier message du client : WhatsApp impose un modèle approuvé. Utilisez « Relancer avec le modèle ».' }
    if ((e as Error).message === 'no_template') return { ok: false, message: 'Aucun modèle WhatsApp configuré (Paramètres > Notifications).' }
    if (/132001|template/i.test(b)) return { ok: false, message: 'Le modèle WhatsApp n’est pas encore approuvé par Meta.' }
    return { ok: false, message: 'Envoi refusé par WhatsApp. Détail : ' + b.slice(0, 160) }
  }
}

export async function setQuoteStatus(f: FormData) {
  const db = await requireAdmin('devis.demandes.traiter')
  const id = str(f, 'id')
  const upd: Record<string, unknown> = {}
  if (f.has('status')) {
    const next = str(f, 'status')
    const { data: cur } = await db.from('quote_requests').select('status').eq('id', id).maybeSingle()
    if (!cur || !['new', 'in_progress', 'done', 'archived'].includes(next)) return
    // Après « Traitée », le seul statut possible est « Archivée » ; une demande archivée ne change plus.
    if (cur.status === 'archived' && next !== 'archived') return
    if (cur.status === 'done' && next !== 'done' && next !== 'archived') return
    if (next === 'done' || next === 'archived') {
      // Terminé : plus aucun brouillon, les documents deviennent consultables seulement (aperçu).
      await db.from('quotes').update({ archived: true }).eq('request_id', id).eq('archived', false).in('status', next === 'archived' ? ['brouillon', 'envoye', 'accepte', 'refuse', 'expire'] : ['brouillon'])
    }
    upd.status = next
  }
  if (f.has('admin_notes')) upd.admin_notes = str(f, 'admin_notes') || null
  await db.from('quote_requests').update(upd).eq('id', id)
  revalidatePath('/admin/devis')
  revalidatePath('/admin/documents')
}

export async function setEnrollmentStatus(f: FormData) {
  const db = await requireAdmin('formations.inscriptions.confirmer')
  const status = str(f, 'status')
  await db.from('training_enrollments').update({ status, paid_at: status === 'paid' ? new Date().toISOString() : null }).eq('id', str(f, 'id'))
  revalidatePath('/admin/inscriptions')
}

export async function setRegistrationStatus(f: FormData) {
  const db = await requireAdmin('evenements.participants.valider')
  await db.from('event_registrations').update({ status: str(f, 'status') }).eq('id', str(f, 'id'))
  revalidatePath('/admin/participants')
  revalidatePath('/evenements', 'layout')
}

export async function setOrderStatus(f: FormData) {
  const db = await requireAdmin('boutique.commandes.traiter')
  const status = str(f, 'status')
  await db.from('orders').update({ status, paid_at: status === 'paid' ? new Date().toISOString() : null }).eq('id', str(f, 'id'))
  revalidatePath('/admin/commandes')
}

export async function saveRow(f: FormData) {
  const table = str(f, '_table')
  const db = await requireAdmin(permForTable(table, 'modifier'))
  const def = TABLES[table]
  if (!def) return
  const row: Record<string, unknown> = {}
  for (const field of def.fields) {
    const raw = str(f, field.name)
    if (field.type === 'bool') row[field.name] = f.get(field.name) === 'on'
    else if (field.type === 'number' && field.name === 'discount_percent') row[field.name] = Math.min(90, Math.max(0, Math.round(Number(raw) || 0)))
    else if (field.type === 'number') row[field.name] = raw === '' && !field.required ? null : Number(raw)
    else if (field.type === 'datetime') row[field.name] = raw ? `${raw}:00+00:00` : null
    else if (field.type === 'list' || field.type === 'gallery') row[field.name] = raw.split('\n').map((s) => s.trim()).filter(Boolean)
    else if (field.type === 'json') { try { row[field.name] = JSON.parse(raw) } catch { return } }
    else if (field.type === 'ref' && raw === '') return
    else row[field.name] = raw === '' && !field.required ? null : raw
  }
  const id = str(f, '_id')
  if (id) await db.from(table).update(row).eq(def.key, id)
  else await db.from(table).insert(row)
  revalidatePath('/', 'layout')
}

export async function deleteRow(f: FormData) {
  const table = str(f, '_table')
  const db = await requireAdmin(permForTable(table, 'supprimer'))
  const def = TABLES[table]
  if (!def) return
  await db.from(table).delete().eq(def.key, str(f, '_id'))
  revalidatePath('/', 'layout')
}

