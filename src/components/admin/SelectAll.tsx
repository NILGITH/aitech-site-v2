'use client'
import { useEffect, useRef, useState } from 'react'

/** Case « tout sélectionner » d'une liste : coche seulement les lignes visibles (après recherche ou filtre) et compte la sélection. Les cases de ligne portent `name="ids"` et `form="<id du formulaire>"`. */
export default function SelectAll({ form, label = 'Tout sélectionner' }: { form: string; label?: string }) {
  const all = useRef<HTMLInputElement>(null)
  const [n, setN] = useState(0)
  const boxes = () => Array.from(document.querySelectorAll<HTMLInputElement>(`input[type=checkbox][name=ids][form=${form}]`))
  const count = () => {
    const b = boxes()
    setN(b.filter((x) => x.checked).length)
    if (all.current) { const vis = b.filter((x) => !x.closest('[hidden]')); all.current.checked = vis.length > 0 && vis.every((x) => x.checked) }
  }
  useEffect(() => {
    const on = (e: Event) => { const t = e.target as HTMLInputElement; if (t?.name === 'ids' && t.getAttribute('form') === form) count() }
    document.addEventListener('change', on)
    return () => document.removeEventListener('change', on)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form])
  return (
    <label className="bulk-all">
      <input ref={all} type="checkbox" onChange={(e) => { boxes().filter((x) => !x.closest('[hidden]')).forEach((x) => { x.checked = e.target.checked }); count() }} />
      {label}{n > 0 && <strong> · {n} sélectionné{n > 1 ? 's' : ''}</strong>}
    </label>
  )
}
