'use client'
import { useActionState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'

export type ChatEvent = { key: string; kind: string; side: 'client' | 'equipe'; author: string | null; body: string | null; at: string; internal?: boolean }
export type ChatState = { ok?: boolean; message?: string }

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
          <p>{e.body}</p>
        </div>
      ) : (
        <div key={e.key} className="chat-sys"><span>{e.body} · {hm(e.at)}</span></div>
      ))}
    </div>
  )
}

export function Composer({ action, id, internalOption = false, placeholder = 'Écrivez votre message…' }: { action: (s: ChatState, f: FormData) => Promise<ChatState>; id: string; internalOption?: boolean; placeholder?: string }) {
  const [s, run, pending] = useActionState(action, {} as ChatState)
  const form = useRef<HTMLFormElement>(null)
  const router = useRouter()
  useEffect(() => { if (s.ok) { form.current?.reset(); router.refresh() } }, [s, router])
  return (
    <form action={run} ref={form} className="chat-form">
      <input type="hidden" name="id" value={id} />
      <textarea name="body" rows={2} required maxLength={3000} placeholder={placeholder} aria-label="Votre message"
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.current?.requestSubmit() } }} />
      <div className="chat-act">
        {internalOption && <label><input type="checkbox" name="internal" /> Note interne (invisible pour le client)</label>}
        {s.message && !s.ok && <span role="alert" className="chat-err">{s.message}</span>}
        <button type="submit" className="chat-send" disabled={pending}>{pending ? '…' : 'Envoyer'}</button>
      </div>
    </form>
  )
}
