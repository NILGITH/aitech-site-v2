'use client'
import { useState } from 'react'
import { createBrowserClient } from '@supabase/ssr'
import { LETTER_BUCKET, LETTER_FILES_MAX, LETTER_FILE_MB, type LetterFile } from '@/lib/letter-files'

const BLOCKED = /\.(exe|bat|cmd|com|scr|js|vbs|msi|jar|ps1|sh)$/i
/** Pièces jointes du courrier : un ou plusieurs fichiers, envoyés dans le stockage privé puis joints à l'e-mail. */
export default function LetterFiles({ initial = [], disabled = false }: { initial?: LetterFile[]; disabled?: boolean }) {
  const [files, setFiles] = useState<LetterFile[]>(initial)
  const [msg, setMsg] = useState<{ t: string; err?: boolean }>({ t: '' })
  const [busy, setBusy] = useState(false)
  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const list = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (!list.length) return
    if (files.length + list.length > LETTER_FILES_MAX) return setMsg({ t: `${LETTER_FILES_MAX} fichiers au maximum.`, err: true })
    setBusy(true); setMsg({ t: 'Envoi…' })
    const db = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
    const added: LetterFile[] = []
    let err = ''
    for (const f of list) {
      if (f.size > LETTER_FILE_MB * 1024 * 1024) { err = `${f.name} : ${LETTER_FILE_MB} Mo maximum.`; continue }
      if (BLOCKED.test(f.name)) { err = `${f.name} : ce type de fichier n’est pas accepté.`; continue }
      const ext = (f.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin'
      const path = `lettres/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
      const { error } = await db.storage.from(LETTER_BUCKET).upload(path, f, { contentType: f.type || 'application/octet-stream' })
      if (error) { err = `${f.name} : envoi impossible. Reconnectez-vous puis réessayez.`; continue }
      added.push({ path, name: f.name, size: f.size })
    }
    if (added.length) setFiles((x) => [...x, ...added])
    setMsg(err ? { t: err, err: true } : { t: `${added.length} fichier${added.length > 1 ? 's' : ''} ajouté${added.length > 1 ? 's' : ''}. Enregistrez le courrier pour les conserver.` })
    setBusy(false)
  }
  const mo = (n?: number) => (n ? ` (${n >= 1048576 ? `${(n / 1048576).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`})` : '')
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <input type="hidden" name="files" value={JSON.stringify(files)} />
      {!disabled && <div className="field"><label htmlFor="l-files">Ajouter des fichiers (un ou plusieurs)</label><input id="l-files" type="file" multiple onChange={pick} disabled={busy} /></div>}
      {files.length > 0 && <ul style={{ margin: 0, paddingLeft: 18 }}>{files.map((f) => <li key={f.path}>{f.name}{mo(f.size)} {!disabled && <button type="button" className="a-copy" onClick={() => setFiles((x) => x.filter((y) => y.path !== f.path))}>Retirer</button>}</li>)}</ul>}
      {msg.t && <span className="a-sub" role="status" style={{ color: msg.err ? '#b42318' : undefined, whiteSpace: 'normal' }}>{msg.t}</span>}
    </div>
  )
}
