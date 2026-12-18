'use client'
import { useEffect, useState } from 'react'

/** Cadre de l'Assistance IA : historique repliable à gauche, conversation à droite. */
export default function Shell({ hist, children }: { hist: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = useState(true)
  // eslint-disable-next-line react-hooks/set-state-in-effect -- ne se lit qu'au montage côté navigateur
  useEffect(() => { if (window.matchMedia('(max-width: 900px)').matches) setOpen(false) }, [])
  return (
    <div className={`ai-app${open ? '' : ' hist-closed'}`}>
      <div className="ai-rail" hidden={!open}>{hist}</div>
      <section className="ai-main">
        <button type="button" className="ai-toggle" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={open ? 'Masquer les discussions' : 'Afficher les discussions'}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10" /></svg>
          <span>{open ? 'Masquer' : 'Discussions'}</span>
        </button>
        {children}
      </section>
    </div>
  )
}
