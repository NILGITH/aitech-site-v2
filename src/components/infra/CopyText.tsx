'use client'
import { useState } from 'react'

/** Affiche un lien d'accès avec un bouton de copie. */
export default function CopyText({ path }: { path: string }) {
  const [done, setDone] = useState(false)
  const url = typeof window === 'undefined' ? path : `${window.location.origin}${path}`
  async function copy() {
    try { await navigator.clipboard.writeText(`${window.location.origin}${path}`); setDone(true); setTimeout(() => setDone(false), 2000) } catch { window.prompt('Lien à copier :', `${window.location.origin}${path}`) }
  }
  return <span className="g-mini"><code style={{ fontSize: 12.5 }}>{path}</code><button type="button" className="a-copy" onClick={copy} title={url}>{done ? 'Lien copié' : 'Copier le lien'}</button></span>
}
