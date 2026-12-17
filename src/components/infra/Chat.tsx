'use client'
import { useActionState, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createBrowserClient } from '@supabase/ssr'
import { PJ_BUCKET, PJ_MAX, PJ_TYPES } from '@/lib/infra-files'

export type ChatEvent = { key: string; kind: string; side: 'client' | 'equipe'; author: string | null; body: string | null; at: string; internal?: boolean; files?: Pj[] }
export type Pj = { name: string; path: string; size: number; type: string }
export type ChatState = { ok?: boolean; message?: string }

const base = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${PJ_BUCKET}/`
const url = (p: string) => base + p.split('/').map(encodeURIComponent).join('/')
const sz = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`)
const hm = (s: string) => new Date(s).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Abidjan' })

/** Fil de discussion du ticket : bulles de chat, mise à jour automatique tant que la conversation est ouverte. */
export function ChatLog({ events, me, live, admin = false }: { events: ChatEvent[]; me: 'client' | 'equipe'; live: boolean; admin?: boolean }) {
  const router = useRouter()
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }) }, [events.length])
  useEffect(() => {
    if (!live) return
    const t = setInterval(() => { if (document.visibilityState === 'visible') router.refresh() }, 8000)
    return () => clearInterval(t)
  }, [live, router])
  return (
    <div className={admin ? 'chat admin' : 'chat'} ref={box} role="log" aria-live="polite" aria-label="Conversation">
      {events.length === 0 && <p className="chat-empty">Aucun message pour le moment.</p>}
      {events.map((e) => e.kind === 'message' || e.kind === 'note' || e.kind === 'creation_msg' ? (
        <div key={e.key} className={`chat-b ${e.side === me ? 'me' : 'other'}${e.internal ? ' internal' : ''}`}>
          <small>{e.internal ? 'Note interne · ' : ''}{e.author ?? (e.side === 'equipe' ? 'AITECH' : 'Client')} · {hm(e.at)}</small>
          {e.body && <p>{e.body}</p>}
          {e.files && e.files.length > 0 && (
            <ul className="chat-files">
              {e.files.map((f) => (
                <li key={f.path}>
                  {f.type.startsWith('image/') && <a href={url(f.path)} target="_blank" rel="noopener noreferrer"><img src={url(f.path)} alt={f.name} loading="lazy" /></a>}
                  <a href={url(f.path)} target="_blank" rel="noopener noreferrer" download={f.name}>📎 {f.name} <small>({sz(f.size)})</small></a>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div key={e.key} className="chat-sys"><span>{e.body} · {hm(e.at)}</span></div>
      ))}
    </div>
  )
}

export function Composer({ action, id, internalOption = false, placeholder = 'Écrivez votre message…' }: { action: (s: ChatState, f: FormData) => Promise<ChatState>; id: string; internalOption?: boolean; placeholder?: string }) {
  const [files, setFiles] = useState<Pj[]>([])
  const [s, run, pending] = useActionState(async (prev: ChatState, f: FormData) => { const r = await action(prev, f); if (r.ok) setFiles([]); return r }, {} as ChatState)
  const form = useRef<HTMLFormElement>(null)
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const pick = useRef<HTMLInputElement>(null)
  useEffect(() => { if (s.ok) { form.current?.reset(); router.refresh() } }, [s, router])

  /** Dépose les fichiers choisis dans le dossier du ticket ; seuls leurs références partent avec le message. */
  async function upload(list: FileList | null) {
    if (!list?.length) return
    setErr('')
    const todo = Array.from(list).slice(0, 5 - files.length)
    if (list.length > todo.length) setErr('5 fichiers au maximum par message.')
    setBusy(true)
    const db = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
    const added: Pj[] = []
    for (const f of todo) {
      if (f.size > PJ_MAX) { setErr(`« ${f.name} » dépasse 15 Mo.`); continue }
      const type = f.type || 'application/octet-stream'
      if (!PJ_TYPES.includes(type)) { setErr(`« ${f.name} » : type non accepté (images, PDF, Word, Excel, PowerPoint, texte, ZIP).`); continue }
      const safe = f.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80)
      const path = `${id}/${crypto.randomUUID()}-${safe}`
      const { error } = await db.storage.from(PJ_BUCKET).upload(path, f, { contentType: type, cacheControl: '31536000' })
      if (error) setErr(`« ${f.name} » n’a pas pu être envoyé.`)
      else added.push({ name: f.name, path, size: f.size, type })
    }
    setFiles((x) => [...x, ...added])
    setBusy(false)
    if (pick.current) pick.current.value = ''
  }
  return (
    <form action={run} ref={form} className="chat-form">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="files" value={JSON.stringify(files)} />
      <textarea name="body" rows={2} required={files.length === 0} maxLength={3000} placeholder={placeholder} aria-label="Votre message"
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.current?.requestSubmit() } }} />
      {files.length > 0 && (
        <ul className="chat-pending" aria-label="Fichiers joints">
          {files.map((f) => <li key={f.path}>📎 {f.name} <small>({sz(f.size)})</small> <button type="button" onClick={() => setFiles((x) => x.filter((y) => y.path !== f.path))} aria-label={`Retirer ${f.name}`}>×</button></li>)}
        </ul>
      )}
      <div className="chat-act">
        <input ref={pick} type="file" multiple hidden accept={PJ_TYPES.join(',')} onChange={(e) => upload(e.target.files)} />
        <button type="button" className="chat-attach" disabled={busy || files.length >= 5} onClick={() => pick.current?.click()}>{busy ? 'Envoi du fichier…' : '📎 Joindre un fichier'}</button>
        {err && <span role="alert" className="chat-err">{err}</span>}
        {internalOption && <label><input type="checkbox" name="internal" /> Note interne (invisible pour le client)</label>}
        {s.message && !s.ok && <span role="alert" className="chat-err">{s.message}</span>}
        <button type="submit" className="chat-send" disabled={pending || busy}>{pending ? '…' : 'Envoyer'}</button>
      </div>
    </form>
  )
}
