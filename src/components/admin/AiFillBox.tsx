'use client'
import { useRef, useState, useTransition } from 'react'
import { aiFillAccounting, type AiFill } from '@/app/gestion-actions'

const init: AiFill = { ok: false, message: '' }
const MAX = 3.8 * 1024 * 1024
const ACCEPT = '.pdf,.docx,.eml,.txt,.csv,.png,.jpg,.jpeg,.webp'

/** Met une valeur dans un champ de formulaire non contrôlé en prévenant le navigateur (et React) du changement. */
function setField(form: HTMLFormElement, name: string, value: string) {
  const el = form.elements.namedItem(name)
  if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) || !value) return
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
}

/** Bloc « remplir avec l'IA » : à placer DANS le formulaire de facture ou de dépense. Le document n'est envoyé qu'à l'IA, jamais enregistré. */
export default function AiFillBox({ kind }: { kind: 'facture' | 'depense' }) {
  const [file, setFile] = useState<File | null>(null)
  const [text, setText] = useState('')
  const [msg, setMsg] = useState<AiFill>(init)
  const [busy, start] = useTransition()
  const root = useRef<HTMLDivElement>(null)
  function run() {
    if (file && file.size > MAX) return setMsg({ ok: false, message: 'Fichier trop lourd (3,8 Mo maximum).' })
    const fd = new FormData(); fd.set('kind', kind); fd.set('text', text); if (file) fd.set('file', file)
    setMsg({ ok: true, message: 'Lecture du document… (jusqu’à une minute)' })
    start(async () => {
      const res = await aiFillAccounting(init, fd)
      const form = root.current?.closest('form')
      if (res.ok && res.fields && form) for (const [k, v] of Object.entries(res.fields)) setField(form, k, v)
      setMsg(res)
    })
  }
  return (
    <div ref={root} className="wide a-card" style={{ padding: 12, gridColumn: '1 / -1' }}>
      <strong>Remplir avec l’IA à partir d’un document</strong>
      <p className="muted" style={{ margin: '4px 0 8px' }}>{kind === 'facture' ? 'Déposez un bon de commande, un devis signé ou un courrier du client' : 'Déposez la facture ou le reçu du fournisseur (PDF ou photo)'} : l’IA propose les champs, vous relisez avant d’enregistrer.</p>
      <input type="file" accept={ACCEPT} onChange={(e) => { setFile(e.target.files?.[0] ?? null); setMsg(init) }} aria-label="Document à lire" />
      <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="ou collez ici le texte du document" style={{ width: '100%', marginTop: 8 }} maxLength={20000} />
      <button type="button" className="btn small" onClick={run} disabled={busy || (!file && text.trim().length < 15)} style={{ marginTop: 8 }}>{busy ? 'Lecture en cours…' : 'Lire le document et préremplir'}</button>
      {msg.message && <p role="status" className={msg.ok ? 'notice' : 'notice err'}>{msg.message}</p>}
    </div>
  )
}
