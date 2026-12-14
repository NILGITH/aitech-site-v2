'use client'
import { useState, useTransition } from 'react'
import { askAssistant, type Turn } from '@/app/tasks-actions'
import Rich from './Rich'

export default function Chat({ ideas }: { ideas: string[] }) {
  const [turns, setTurns] = useState<Turn[]>([])
  const [text, setText] = useState('')
  const [pending, start] = useTransition()
  const send = (q: string) => {
    if (!q.trim() || pending) return
    const history = turns
    setTurns([...turns, { role: 'user', content: q }]); setText('')
    start(async () => { const r = await askAssistant(history, q); setTurns((t) => [...t, { role: 'assistant', content: r.answer, provider: r.provider }]) })
  }
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>{ideas.map((i) => <button key={i} type="button" className="btn small" onClick={() => send(i)} disabled={pending}>{i}</button>)}</div>
      <div className="stack" style={{ gap: 10 }} aria-live="polite">
        {turns.map((t, i) => <div key={i} className="a-card" style={{ padding: 12, background: t.role === 'user' ? '#f4f6f8' : undefined }}><strong>{t.role === 'user' ? 'Vous' : 'Assistance IA'}</strong>{t.provider && <small className="muted"> · réponse de {t.provider}</small>}<br />{t.role === 'assistant' ? <Rich content={t.content} /> : <span style={{ whiteSpace: 'pre-wrap' }}>{t.content}</span>}</div>)}
        {pending && <p className="muted">L’IA réfléchit…</p>}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(text) }} className="stack" style={{ gap: 8 }}>
        <label htmlFor="q" className="muted">Votre question</label>
        <textarea id="q" rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} />
        <button className="btn" type="submit" disabled={pending} style={{ alignSelf: 'flex-start' }}>Envoyer</button>
      </form>
    </div>
  )
}
