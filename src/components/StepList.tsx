'use client'
import { useState, useTransition } from 'react'
import { toggleStep } from '@/app/tasks-actions'
import type { Step } from '@/lib/tasks'

/** Sous-tâches à cocher d'une tâche, avec la progression. */
export default function StepList({ steps, locked = false }: { steps: Step[]; locked?: boolean }) {
  const [items, setItems] = useState(steps)
  const [, start] = useTransition()
  const done = items.filter((s) => s.done).length
  const flip = (s: Step) => {
    const next = !s.done
    setItems((l) => l.map((x) => (x.id === s.id ? { ...x, done: next } : x)))
    start(async () => { const r = await toggleStep(s.id, next); if (!r.ok) setItems((l) => l.map((x) => (x.id === s.id ? { ...x, done: !next } : x))) })
  }
  return (
    <div className="tk-steps">
      <div className="tk-steps-head"><strong>Sous-tâches</strong><span>{done}/{items.length}</span></div>
      <div className="tk-steps-bar" aria-hidden="true"><i style={{ width: `${items.length ? (done / items.length) * 100 : 0}%` }} /></div>
      <ul>
        {items.map((s) => (
          <li key={s.id} className={s.done ? 'on' : ''}>
            <label><input type="checkbox" checked={s.done} disabled={locked} onChange={() => flip(s)} /><span>{s.label}</span></label>
          </li>
        ))}
      </ul>
    </div>
  )
}
