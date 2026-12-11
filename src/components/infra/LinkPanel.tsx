'use client'
import { useState } from 'react'

/** Lien d'accès de l'entreprise : copier, ouvrir. L'envoi aux contacts est un formulaire serveur placé à côté. */
export default function LinkPanel({ path, children }: { path: string; children?: React.ReactNode }) {
  const [done, setDone] = useState(false)
  async function copy() {
    const url = `${window.location.origin}${path}`
    try { await navigator.clipboard.writeText(url); setDone(true); setTimeout(() => setDone(false), 2000) } catch { window.prompt('Lien à copier :', url) }
  }
  return (
    <div className="ent-link">
      <p className="ent-link-t"><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>Lien d’accès de l’entreprise · connexion par code</p>
      <div className="ent-link-r">
        <code className="ent-url">{typeof window === 'undefined' ? path : `${window.location.origin}${path}`}</code>
        <button type="button" className="ent-btn dark" onClick={copy}>{done ? 'Lien copié' : 'Copier le lien'}</button>
        {children}
        <a className="ent-btn" href={path} target="_blank" rel="noopener">Ouvrir</a>
      </div>
    </div>
  )
}
