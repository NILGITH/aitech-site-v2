'use client'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

export type LiveFilterDef = { key: string; label: string; options: [value: string, label: string][] }

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/**
 * Recherche et filtres dynamiques sur une liste déjà affichée : on tape, la liste se réduit tout de suite, sans recharger la page.
 * Chaque ligne à filtrer porte `data-row` (ou est une ligne de tableau `tbody > tr`) ; un filtre « statut » lit `data-f-statut` sur la ligne.
 */
export default function LiveFilter({ children, placeholder = 'Rechercher…', filters = [], empty = 'Aucun résultat pour cette recherche.' }: { children: ReactNode; placeholder?: string; filters?: LiveFilterDef[]; empty?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<Record<string, string>>({})
  const [shown, setShown] = useState<number | null>(null)
  const apply = useCallback(() => {
    const root = box.current
    if (!root) return
    // On ne garde que les lignes de plus haut niveau (pas les lignes imbriquées dans une autre ligne filtrable).
    const top = Array.from(root.querySelectorAll<HTMLElement>('[data-row], tbody > tr')).filter((r) => !r.parentElement?.closest('[data-row], tbody > tr'))
    const words = norm(q).split(/\s+/).filter(Boolean)
    let n = 0
    for (const r of top) {
      const text = norm(r.textContent ?? '')
      const okText = words.every((w) => text.includes(w))
      const okF = filters.every((f) => !sel[f.key] || (r.dataset[`f${f.key.charAt(0).toUpperCase()}${f.key.slice(1)}`] ?? '').split('|').includes(sel[f.key]))
      const vis = okText && okF
      r.hidden = !vis
      if (vis) n++
    }
    setShown(top.length ? n : null)
  }, [q, sel, filters])
  useEffect(() => { apply() }, [apply])
  return (
    <>
      <div className="a-toolbar live-bar" role="search">
        {filters.map((f) => (
          <label key={f.key} className="live-f">{f.label}
            <select value={sel[f.key] ?? ''} onChange={(e) => setSel((s) => ({ ...s, [f.key]: e.target.value }))}>
              <option value="">Tous</option>
              {f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        ))}
        <input className="a-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
      </div>
      <div ref={box}>
        {children}
        {shown === 0 && <p className="a-empty" role="status">{empty}</p>}
      </div>
    </>
  )
}
