'use client'
import { useEffect, useRef, useState, useTransition } from 'react'
import { teamMembers, transferTask } from '@/app/tasks-actions'
import { toast } from '@/components/ActForm'

type M = { user_id: string; name: string; postes: string[] }

/** Bouton « Transférer » devant la tâche : choisir un membre, ajouter un mot, envoyer. */
export default function TransferButton({ id, title }: { id: string; title: string }) {
  const [open, setOpen] = useState(false)
  const [members, setMembers] = useState<M[] | null>(null)
  const [pending, start] = useTransition()
  const [err, setErr] = useState('')
  const ref = useRef<HTMLFormElement>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 })

  useEffect(() => {
    if (!open) return
    const close = (e: Event) => { if (e.target instanceof Node && ref.current?.contains(e.target)) return; setOpen(false) }
    window.addEventListener('scroll', close, true); window.addEventListener('resize', close)
    return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close) }
  }, [open])

  async function toggle() {
    if (!open && btn.current) {
      // Position fixe : le panneau n'est jamais coupé par la liste, et s'ouvre vers le haut s'il manque de place en bas.
      const r = btn.current.getBoundingClientRect()
      const w = Math.min(300, window.innerWidth - 24), h = 230
      const top = window.innerHeight - r.bottom < h + 12 ? Math.max(8, r.top - h - 6) : r.bottom + 6
      setPos({ top, left: Math.max(12, Math.min(r.right - w, window.innerWidth - w - 12)) })
    }
    setOpen((o) => !o)
    if (!members) setMembers(await teamMembers())
  }
  function send(f: FormData) {
    setErr('')
    start(async () => {
      const r = await transferTask(f)
      if (r.ok) { toast(r.message); setOpen(false) } else setErr(r.message)
    })
  }
  return (
    <div className="tk-transfer">
      <button ref={btn} type="button" className="tk-tr-btn" aria-expanded={open} aria-label={`Transférer « ${title} » à un autre membre`} title="Transférer à un autre membre" onClick={toggle}>⇄</button>
      {open && (
        <form ref={ref} action={send} className="tk-tr-pop" style={{ top: pos.top, left: pos.left }}>
          <input type="hidden" name="id" value={id} />
          <strong>Transférer à…</strong>
          {members === null ? <span className="muted">Chargement…</span> : members.length === 0 ? <span className="muted">Aucun autre membre disponible.</span> : (
            <>
              <select name="to" required defaultValue="" aria-label="Membre">
                <option value="" disabled>Choisir un membre</option>
                {members.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
              </select>
              <input name="note" maxLength={400} placeholder="Un mot pour lui (facultatif)" aria-label="Message" />
              {err && <span className="notice err" role="alert">{err}</span>}
              <div className="tk-tr-act"><button type="submit" className="btn small" disabled={pending}>{pending ? 'Envoi…' : 'Transférer'}</button><button type="button" className="linkbtn" onClick={() => setOpen(false)}>Annuler</button></div>
            </>
          )}
        </form>
      )}
    </div>
  )
}
