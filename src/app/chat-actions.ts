'use server'
import { getAccess } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { CHAT_BUCKET, CHAT_FILE_TYPES, CHAT_MAX_BYTES, CHAT_MAX_FILES, type ChatAttachment, type ChatMsg, type ChatPerson, ChatRoom, ChatRoomData, ChatTopic } from '@/lib/chat'

const UUID = /^[0-9a-f-]{36}$/i
async function ctx() {
  const a = await getAccess()
  if (!a) return null
  const db = await sessionClient()
  return db ? { a, db } : null
}
const msg = (e: { message?: string } | null) => (e?.message ?? 'Action impossible.').replace(/^.*?:\s*/, '')

/** Discussions de la personne connectée, avec messages non lus (la discussion des messages automatiques est créée au besoin). */
export async function chatSummary(): Promise<{ rooms: ChatRoom[]; ready: boolean }> {
  const c = await ctx()
  if (!c) return { rooms: [], ready: false }
  await c.db.rpc('chat_ensure_auto')
  const { data, error } = await c.db.rpc('chat_summary')
  if (error) return { rooms: [], ready: false }
  return { rooms: (data ?? []) as ChatRoom[], ready: true }
}

export async function chatDirectory(): Promise<ChatPerson[]> {
  const c = await ctx()
  if (!c) return []
  const { data } = await c.db.rpc('chat_directory')
  return ((data ?? []) as ChatPerson[]).filter((p) => p.user_id !== c.a.user_id)
}

/** Messages d'une discussion : tout, le fil général (filter = "general") ou un sujet (filter = identifiant du sujet). */
export async function chatRoom(roomId: string, filter: string): Promise<ChatRoomData | null> {
  const c = await ctx()
  if (!c || !UUID.test(roomId)) return null
  const [{ data: mem }, { data: dir }, { data: tps }] = await Promise.all([
    c.db.from('chat_members').select('user_id, role').eq('room_id', roomId),
    c.db.rpc('chat_directory'),
    c.db.from('chat_topics').select('id, title, created_at').eq('room_id', roomId).order('created_at'),
  ])
  if (!mem?.length) return null
  const names = new Map(((dir ?? []) as ChatPerson[]).map((p) => [p.user_id, p.name]))
  let q = c.db.from('chat_messages').select('id, topic_id, user_id, kind, body, reply_to, created_at, attachments').eq('room_id', roomId)
  if (filter === 'general') q = q.is('topic_id', null)
  else if (UUID.test(filter)) q = q.eq('topic_id', filter)
  const { data: ms } = await q.order('created_at', { ascending: false }).limit(200)
  const rows = ((ms ?? []) as Omit<ChatMsg, 'sender'>[]).reverse()
  const paths = rows.flatMap((m) => (m.attachments ?? []).map((a) => a.path))
  const urls = new Map<string, string>()
  if (paths.length) {
    const { data: su } = await c.db.storage.from(CHAT_BUCKET).createSignedUrls(paths, 43200)
    for (const x of su ?? []) if (x.path && x.signedUrl) urls.set(x.path, x.signedUrl)
  }
  const messages: ChatMsg[] = rows.map((m0) => ({ ...m0, attachments: (m0.attachments ?? []).map((a) => ({ ...a, url: urls.get(a.path) })) })).map((m) => ({ ...m, sender: m.kind === 'auto' ? 'Automatique' : m.user_id ? names.get(m.user_id) ?? 'Ancien collaborateur' : 'Automatique' }))
  return {
    messages, topics: (tps ?? []) as ChatTopic[],
    members: mem.map((m) => ({ user_id: m.user_id as string, name: names.get(m.user_id as string) ?? 'Collaborateur', role: m.role as string })),
    me_role: mem.find((m) => m.user_id === c.a.user_id)?.role ?? 'member',
  }
}

export async function chatSend(roomId: string, topicId: string | null, body: string, replyTo: string | null, files: ChatAttachment[] = []): Promise<{ error?: string }> {
  const c = await ctx()
  if (!c || !UUID.test(roomId)) return { error: 'Session expirée.' }
  const text = body.trim().slice(0, 4000)
  const att = (Array.isArray(files) ? files : []).slice(0, CHAT_MAX_FILES)
    .filter((f) => f && typeof f.path === 'string' && f.path.startsWith(`${roomId}/`) && !f.path.includes('..') && CHAT_FILE_TYPES.includes(f.type) && f.size > 0 && f.size <= CHAT_MAX_BYTES)
    .map((f) => ({ name: String(f.name).slice(0, 120), path: f.path, size: Math.round(f.size), type: f.type, ...(f.voice ? { voice: true, duration: Math.min(3600, Math.max(0, Math.round(Number(f.duration) || 0))) } : {}) }))
  if (!text && !att.length) return { error: 'Écrivez un message ou joignez un fichier.' }
  const { error } = await c.db.from('chat_messages').insert({ room_id: roomId, attachments: att, topic_id: topicId && UUID.test(topicId) ? topicId : null, user_id: c.a.user_id, body: text, reply_to: replyTo && UUID.test(replyTo) ? replyTo : null })
  if (error) return { error: 'Message non envoyé.' }
  await c.db.rpc('chat_mark_read', { p_room: roomId })
  return {}
}

export async function chatMarkRead(roomId: string) {
  const c = await ctx()
  if (c && UUID.test(roomId)) await c.db.rpc('chat_mark_read', { p_room: roomId })
}

export async function chatOpenDirect(userId: string): Promise<{ id?: string; error?: string }> {
  const c = await ctx()
  if (!c || !UUID.test(userId)) return { error: 'Session expirée.' }
  const { data, error } = await c.db.rpc('chat_open_direct', { p_other: userId })
  return error ? { error: msg(error) } : { id: data as string }
}

export async function chatCreateGroup(name: string, members: string[]): Promise<{ id?: string; error?: string }> {
  const c = await ctx()
  if (!c) return { error: 'Session expirée.' }
  if (!name.trim()) return { error: 'Donnez un nom au groupe.' }
  const ids = members.filter((m) => UUID.test(m)).slice(0, 100)
  if (!ids.length) return { error: 'Choisissez au moins une personne.' }
  const { data, error } = await c.db.rpc('chat_create_group', { p_name: name.trim().slice(0, 80), p_members: ids })
  return error ? { error: msg(error) } : { id: data as string }
}

export async function chatAddMembers(roomId: string, members: string[]): Promise<{ error?: string }> {
  const c = await ctx()
  if (!c || !UUID.test(roomId)) return { error: 'Session expirée.' }
  const { error } = await c.db.rpc('chat_add_members', { p_room: roomId, p_members: members.filter((m) => UUID.test(m)).slice(0, 100) })
  return error ? { error: msg(error) } : {}
}

export async function chatCreateTopic(roomId: string, title: string): Promise<{ id?: string; error?: string }> {
  const c = await ctx()
  if (!c || !UUID.test(roomId)) return { error: 'Session expirée.' }
  const t = title.trim().slice(0, 80)
  if (!t) return { error: 'Donnez un titre au sujet.' }
  const { data, error } = await c.db.from('chat_topics').insert({ room_id: roomId, title: t, created_by: c.a.user_id }).select('id').single()
  return error || !data ? { error: 'Sujet non créé.' } : { id: data.id as string }
}
