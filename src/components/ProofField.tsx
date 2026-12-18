'use client'
import { useState } from 'react'
import { createBrowserClient } from '@supabase/ssr'
import { COMPTA_BUCKET, type ProofFile } from '@/lib/compta-files'

const MAX = 10 * 1024 * 1024
/** Pièces justificatives (photo, PDF) : envoyées directement dans le stockage privé de la comptabilité. */
export default function ProofField({ folder, initial = [], label = 'Pièces justificatives (facultatif)' }: { folder: 'depenses' | 'encaissements'; initial?: ProofFile[]; label?: string }) {
  const [files, setFiles] = useState<ProofFile[]>(initial)
  const [msg, setMsg] = useState<{ t: string; err?: boolean }>({ t: '' })
  const [busy, setBusy] = useState(false)
  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const list = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (!list.length) return
    if (files.length + list.length > 8) return setMsg({ t: '8 pièces au maximum.', err: true })
    setBusy(true); setMsg({ t: 'Envoi…' })
    const db = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
    const added: ProofFile[] = []
    for (const f of list) {
      if (f.size > MAX) { setMsg({ t: `${f.name} : 10 Mo maximum.`, err: true }); continue }
      if (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(f.type)) { setMsg({ t: `${f.name} : photo JPG, PNG, WebP ou PDF uniquement.`, err: true }); continue }
      const ext = (f.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '')
      const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
      const { error } = await db.storage.from(COMPTA_BUCKET).upload(path, f, { contentType: f.type })
      if (error) { setMsg({ t: `${f.name} : envoi impossible. Reconnectez-vous puis réessayez.`, err: true }); continue }
      added.push({ path, name: f.name })
    }
    if (added.length) { setFiles((x) => [...x, ...added]); setMsg({ t: 'Pièce jointe. Elle est enregistrée avec le formulaire.' }) }
    setBusy(false)
  }
  return (
    <div className="wide" style={{ display: 'grid', gap: 6 }}>
      <label>{label}<input type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" onChange={pick} disabled={busy} /></label>
      <input type="hidden" name="files" value={JSON.stringify(files)} />
      {files.length > 0 && <ul style={{ margin: 0, paddingLeft: 18 }}>{files.map((f) => <li key={f.path}>{f.name} <button type="button" className="a-copy" onClick={() => setFiles((x) => x.filter((y) => y.path !== f.path))}>Retirer</button></li>)}</ul>}
      {msg.t && <span className="a-sub" role="status" style={{ color: msg.err ? '#b42318' : undefined, whiteSpace: 'normal' }}>{msg.t}</span>}
    </div>
  )
}
