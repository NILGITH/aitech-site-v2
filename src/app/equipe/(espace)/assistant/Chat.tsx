'use client'
import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { askAssistant, type Turn } from '@/app/tasks-actions'
import Rich from './Rich'
import VoiceButton from '@/components/VoiceButton'

const ACCEPT = '.pdf,.docx,.eml,.txt,.md,.csv,.html,.htm,.png,.jpg,.jpeg,.webp'

function CopyAll({ text }: { text: string }) {
  const [ok, setOk] = useState(false)
  return <button type="button" className="btn small dark" onClick={async () => { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500) }}>{ok ? 'Copié ✓' : 'Copier la réponse'}</button>
}

export default function Chat({ ideas, conversationId, initial }: { ideas: string[]; conversationId: string | null; initial: Turn[] }) {
  const router = useRouter()
  const [turns, setTurns] = useState<Turn[]>(initial)
  const [cid, setCid] = useState<string | null>(conversationId)
  const [text, setText] = useState('')
  const [auto, setAuto] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [fileErr, setFileErr] = useState('')
  const pick = useRef<HTMLInputElement>(null)
  const [pending, start] = useTransition()
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [turns, pending])
  const send = (q: string) => {
    q = q.trim(); if ((!q && !file) || pending) return
    const f = file
    setTurns((t) => [...t, { role: 'user', content: `${f ? `📎 ${f.name}\n` : ''}${q || (f ? 'Analyse ce document.' : '')}` }]); setText(''); setFile(null); setFileErr('')
    if (pick.current) pick.current.value = ''
    start(async () => {
      let fd: FormData | undefined
      if (f) { fd = new FormData(); fd.set('file', f) }
      const r = await askAssistant(cid, q, fd)
      setTurns((t) => [...t, { role: 'assistant', content: r.answer, provider: r.ok ? r.provider : undefined, error: !r.ok }])
      if (r.ok && r.conversationId && r.conversationId !== cid) { setCid(r.conversationId); window.history.replaceState(null, '', `/equipe/assistant?c=${r.conversationId}`) }
      if (r.ok) router.refresh()
    })
  }
  const grow = (el: HTMLTextAreaElement) => { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 200)}px` }
  return (
    <div className="chat">
      <div className="chat-flow" aria-live="polite">
        <div className="chat-col">
          {turns.length === 0 && (
            <div className="chat-empty">
              <span className="avatar big" aria-hidden="true">IA</span>
              <h2>Comment puis-je vous aider aujourd’hui ?</h2>
              <p className="muted">Choisissez une idée ou écrivez votre demande ci-dessous.</p>
              <div className="ideas">{ideas.map((i) => <button key={i} type="button" className="idea" onClick={() => send(i)} disabled={pending}>{i}</button>)}</div>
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
      </div>
      <div className="chat-dock">
        <form onSubmit={(e) => { e.preventDefault(); send(text) }} className="chat-form">
          <label htmlFor="q" className="sr-only">Votre question</label>
          <textarea id="q" rows={1} value={text} onChange={(e) => { setText(e.target.value); grow(e.target) }} maxLength={4000} placeholder="Posez votre question à l’assistant…"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text) } }} />
          <input ref={pick} type="file" hidden accept={ACCEPT} aria-label="Joindre un fichier"
            onChange={(e) => { const f = e.target.files?.[0] ?? null; if (f && f.size > 3.8 * 1024 * 1024) { setFileErr('Fichier trop lourd (3,8 Mo maximum).'); e.target.value = ''; return } setFileErr(''); setFile(f) }} />
          <button type="button" className="send" style={{ background: 'transparent', color: 'inherit', border: '1px solid currentColor', opacity: 0.8 }} onClick={() => pick.current?.click()} disabled={pending} aria-label="Joindre un fichier" title="Joindre un fichier (PDF, image, Word, e-mail, texte)">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21.4 11.1l-9.2 9.2a6 6 0 01-8.5-8.5l9.2-9.2a4 4 0 015.7 5.7l-9.2 9.2a2 2 0 01-2.8-2.8l8.5-8.5" /></svg>
          </button>
          <VoiceButton value={text} onChange={setText} disabled={pending} onDone={(v) => { if (auto) send(v) }} />
          <button className="send" type="submit" disabled={pending || (!text.trim() && !file)} aria-label="Envoyer">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
          </button>
        </form>
        {file && <p className="chat-note" role="status">📎 {file.name} <button type="button" className="btn small dark" onClick={() => { setFile(null); if (pick.current) pick.current.value = '' }}>Retirer</button></p>}
        {fileErr && <p className="chat-note" role="alert" style={{ color: 'crimson' }}>{fileErr}</p>}
        <label className="chat-note" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} style={{ width: 'auto', minHeight: 0 }} /> Envoyer automatiquement quand j’arrête de dicter (micro)</label>
        <p className="chat-note">Entrée pour envoyer, Maj + Entrée pour aller à la ligne. Joignez un PDF, une image, un Word, un e-mail ou un texte (3,8 Mo max). Relisez toujours avant d’envoyer, ne collez ni mot de passe ni données de clients. 40 questions par jour.</p>
      </div>
    </div>
  )
}
