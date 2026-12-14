'use client'
import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { askAssistant, type Turn } from '@/app/tasks-actions'
import Rich from './Rich'

function CopyAll({ text }: { text: string }) {
  const [ok, setOk] = useState(false)
  return <button type="button" className="btn small dark" onClick={async () => { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500) }}>{ok ? 'Copié ✓' : 'Copier la réponse'}</button>
}

export default function Chat({ ideas, conversationId, initial }: { ideas: string[]; conversationId: string | null; initial: Turn[] }) {
  const router = useRouter()
  const [turns, setTurns] = useState<Turn[]>(initial)
  const [cid, setCid] = useState<string | null>(conversationId)
  const [text, setText] = useState('')
  const [pending, start] = useTransition()
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [turns, pending])
  const send = (q: string) => {
    q = q.trim(); if (!q || pending) return
    setTurns((t) => [...t, { role: 'user', content: q }]); setText('')
    start(async () => {
      const r = await askAssistant(cid, q)
      setTurns((t) => [...t, { role: 'assistant', content: r.answer, provider: r.ok ? r.provider : undefined, error: !r.ok }])
      if (r.ok && r.conversationId && r.conversationId !== cid) { setCid(r.conversationId); window.history.replaceState(null, '', `/equipe/assistant?c=${r.conversationId}`) }
      if (r.ok) router.refresh()
    })
  }
  return (
    <div className="chat">
      <div className="chat-flow" aria-live="polite">
        {turns.length === 0 && (
          <div className="chat-empty">
            <h2 className="h3">Que puis-je faire pour vous ?</h2>
            <p className="muted">Quelques idées pour commencer :</p>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>{ideas.map((i) => <button key={i} type="button" className="btn small" onClick={() => send(i)} disabled={pending}>{i}</button>)}</div>
          </div>
        )}
        {turns.map((t, i) => t.role === 'user'
          ? <div key={i} className="chat-row me"><div className="bubble me" style={{ whiteSpace: 'pre-wrap' }}>{t.content}</div></div>
          : <div key={i} className="chat-row"><span className="avatar" aria-hidden="true">IA</span>
              <div className={`bubble ai${t.error ? ' err' : ''}`}>
                <Rich content={t.content} />
                {!t.error && <div className="bubble-foot"><CopyAll text={t.content} />{t.provider && <small className="muted">réponse de {t.provider}</small>}</div>}
              </div></div>)}
        {pending && <div className="chat-row"><span className="avatar" aria-hidden="true">IA</span><div className="bubble ai"><span className="dots" aria-label="L’IA réfléchit"><i /><i /><i /></span></div></div>}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(text) }} className="chat-form">
        <label htmlFor="q" className="sr-only">Votre question</label>
        <textarea id="q" rows={2} value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} placeholder="Écrivez votre question… (Entrée pour envoyer, Maj + Entrée pour aller à la ligne)"
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text) } }} />
        <button className="btn" type="submit" disabled={pending || !text.trim()}>Envoyer</button>
      </form>
    </div>
  )
}
