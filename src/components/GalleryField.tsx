'use client'
import { useState } from 'react'
import { createBrowserClient } from '@supabase/ssr'

const MAX = 5 * 1024 * 1024

/** Plusieurs images : envoi dans le stockage Supabase, ordre modifiable, une adresse par ligne enregistrée. */
export default function GalleryField({ id, name, label, value, folder }: { id: string; name: string; label: string; value: string[]; folder: string }) {
  const [urls, setUrls] = useState<string[]>(value)
  const [state, setState] = useState<{ busy: boolean; message: string; error?: boolean }>({ busy: false, message: '' })

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (!files.length) return
    if (files.some((f) => !f.type.startsWith('image/'))) return setState({ busy: false, error: true, message: 'Choisissez uniquement des images (JPG, PNG, WebP).' })
    if (files.some((f) => f.size > MAX)) return setState({ busy: false, error: true, message: 'Une image est trop lourde : 5 Mo maximum chacune.' })
    setState({ busy: true, message: 'Envoi des images…' })
    const db = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
    const added: string[] = []
    for (const file of files) {
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '')
      const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
      const { error } = await db.storage.from('media').upload(path, file, { cacheControl: '31536000', contentType: file.type })
      if (error) { setUrls((u) => [...u, ...added]); return setState({ busy: false, error: true, message: "Une image n'a pas pu être envoyée. Reconnectez-vous puis réessayez." }) }
      added.push(db.storage.from('media').getPublicUrl(path).data.publicUrl)
    }
    setUrls((u) => [...u, ...added])
    setState({ busy: false, message: `${added.length} image${added.length > 1 ? 's' : ''} ajoutée${added.length > 1 ? 's' : ''}. Cliquez sur Enregistrer pour appliquer.` })
  }
  const move = (i: number, d: number) => setUrls((u) => { const n = [...u]; const j = i + d; if (j < 0 || j >= n.length) return u; [n[i], n[j]] = [n[j], n[i]]; return n })

  return (
    <div className="field imgfield">
      <label htmlFor={id}>{label}</label>
      <input type="hidden" name={name} value={urls.join('\n')} />
      <div className="gal-grid">
        {urls.map((u, i) => (
          <div key={u} className="gal-item">
            <img src={u} alt={`Image ${i + 1}`} />
            <div className="gal-actions">
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Avancer">←</button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === urls.length - 1} aria-label="Reculer">→</button>
              <button type="button" onClick={() => setUrls((x) => x.filter((_, k) => k !== i))} aria-label="Retirer l’image">✕</button>
            </div>
          </div>
        ))}
        {urls.length === 0 && <div className="imgfield-empty">Aucune image supplémentaire</div>}
      </div>
      <input id={id} type="file" multiple accept="image/png,image/jpeg,image/webp,image/avif" onChange={upload} disabled={state.busy} />
      <p role="status" className={state.error ? 'imgfield-err' : 'muted'} style={{ fontSize: 14 }}>{state.message || 'Plusieurs images possibles (JPG, PNG ou WebP, 5 Mo chacune). Les flèches changent l’ordre.'}</p>
    </div>
  )
}
