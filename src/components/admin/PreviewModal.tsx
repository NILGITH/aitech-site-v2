'use client'
import { useEffect, useRef, useState } from 'react'

/** Aperçu d'un document dans une fenêtre superposée, sans quitter la page : on peut l'agrandir, le télécharger ou le fermer. */
export default function PreviewModal({ src, title, downloadHref, label = 'Aperçu', className = 'btn small ghost' }: { src: string; title: string; downloadHref?: string; label?: string; className?: string }) {
  const [open, setOpen] = useState(false)
  const [big, setBig] = useState(false)
  const frame = useRef<HTMLIFrameElement>(null)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  }, [open])
  const close = () => { setOpen(false); setBig(false) }
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{label}</button>
      {open && (
        <div className="pv-back" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => { if (e.target === e.currentTarget) close() }}>
          <div className={`pv-box${big ? ' big' : ''}`}>
            <div className="pv-bar">
              <strong>{title}</strong>
              <span>
                <button type="button" className="btn small ghost" onClick={() => setBig((b) => !b)}>{big ? 'Réduire' : 'Agrandir'}</button>
                {downloadHref
                  ? <a className="btn small" href={downloadHref}>Télécharger (PDF)</a>
                  : <button type="button" className="btn small" onClick={() => frame.current?.contentWindow?.print()}>Télécharger (PDF)</button>}
                <button type="button" className="btn small ghost" onClick={close}>Fermer</button>
              </span>
            </div>
            <iframe ref={frame} src={src} title={title} />
          </div>
        </div>
      )}
    </>
  )
}
