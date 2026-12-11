'use client'
import { useEffect, useState } from 'react'

type Evt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

/** Bouton « Installer l'application » (Chrome, Edge, Android) ; explication pour iPhone/iPad ; enregistre le service worker. */
export default function InstallApp({ className = 'install-app' }: { className?: string }) {
  const [evt, setEvt] = useState<Evt | null>(null)
  const [ios, setIos] = useState(false)
  const [help, setHelp] = useState(false)
  useEffect(() => {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone
    const t = setTimeout(() => setIos(!standalone && /iphone|ipad|ipod/i.test(navigator.userAgent)), 0)
    const on = (e: Event) => { e.preventDefault(); setEvt(e as Evt) }
    window.addEventListener('beforeinstallprompt', on)
    return () => { clearTimeout(t); window.removeEventListener('beforeinstallprompt', on) }
  }, [])
  if (!evt && !ios) return null
  return (
    <div className={className}>
      <button type="button" onClick={async () => { if (evt) { await evt.prompt(); setEvt(null) } else setHelp((v) => !v) }}>Installer l’application</button>
      {help && <p role="status">Sur iPhone ou iPad : touchez Partager, puis « Sur l’écran d’accueil ».</p>}
    </div>
  )
}
