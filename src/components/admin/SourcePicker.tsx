'use client'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'

export type Source = { type: 'facture' | 'devis' | 'proforma' | 'depense'; id: string; label: string; sub: string }
const TYPES: [string, string][] = [['facture', 'Facture'], ['devis', 'Devis'], ['proforma', 'Proforma'], ['depense', 'Dépense']]
const PARAM: Record<Source['type'], string> = { facture: 'invoice', devis: 'quote', proforma: 'quote', depense: 'bl_expense' }
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** Choix du document d'origine d'un bordereau : filtre par type, recherche dynamique, un clic préremplit le formulaire. */
export default function SourcePicker({ sources, hint = 'Partir d’un document existant (facultatif)' }: { sources: Source[]; hint?: string }) {
  const router = useRouter()
  const [type, setType] = useState('')
  const [q, setQ] = useState('')
  const list = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean)
    return sources.filter((s) => (!type || s.type === type) && words.every((w) => norm(`${s.label} ${s.sub}`).includes(w))).slice(0, 40)
  }, [sources, type, q])
  return (
    <div className="sp-box">
      <strong>{hint}</strong>
      <div className="live-bar">
        <label className="live-f">Type
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Tous</option>
            {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <input className="a-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Numéro, client, objet, bénéficiaire…" aria-label="Rechercher le document d’origine" />
      </div>
      <ul className="sp-list" role="listbox" aria-label="Documents d’origine">
        {list.map((s) => (
          <li key={`${s.type}-${s.id}`}>
            <button type="button" onClick={() => router.push(`/admin/compta?tab=logistique&${PARAM[s.type]}=${s.id}`)}>
              <span className="sp-t">{TYPES.find(([v]) => v === s.type)?.[1]}</span> <strong>{s.label}</strong> <span className="a-sub">{s.sub}</span>
            </button>
          </li>
        ))}
        {list.length === 0 && <li className="a-sub">Aucun document ne correspond.</li>}
      </ul>
    </div>
  )
}
