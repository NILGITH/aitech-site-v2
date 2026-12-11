'use client'
import { useEffect, useState, useSyncExternalStore } from 'react'

type Evt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

// L'événement d'installation n'est émis qu'une fois par chargement de page : on le garde au niveau du module
// pour qu'un bouton affiché plus tard (après l'écran de bienvenue, par exemple) puisse encore l'utiliser.
let deferred: Evt | null = null
const subs = new Set<() => void>()
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as Evt; subs.forEach((f) => f()) })
  window.addEventListener('appinstalled', () => { deferred = null; subs.forEach((f) => f()) })
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})
}
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }

/** Bouton « Installer l'application » (PWA) : installation directe quand le navigateur la propose, explication sinon. */
export default function InstallApp({ className = 'install-app' }: { className?: string }) {
  const evt = useSyncExternalStore(subscribe, () => deferred, () => null)
  const [state, setState] = useState<{ ready: boolean; installed: boolean; ios: boolean }>({ ready: false, installed: false, ios: false })
  const [help, setHelp] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setState({
      ready: true,
      installed: window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as unknown as { standalone?: boolean }).standalone),
      ios: /iphone|ipad|ipod/i.test(navigator.userAgent),
    }), 0)
    return () => clearTimeout(t)
  }, [])
  if (!state.ready || state.installed) return null
  return (
    <div className={className}>
      <button type="button" onClick={async () => { if (evt) { await evt.prompt(); deferred = null; subs.forEach((f) => f()) } else setHelp((v) => !v) }}>Installer l’application</button>
      {help && <p role="status">{state.ios ? 'Sur iPhone ou iPad, dans Safari : touchez Partager, puis « Sur l’écran d’accueil ».' : 'Dans le menu de votre navigateur (⋮ ou ⋯), choisissez « Installer l’application » ou « Ajouter à l’écran d’accueil ». Sur ordinateur, utilisez Chrome ou Edge ; l’icône d’installation apparaît aussi dans la barre d’adresse.'}</p>}
    </div>
  )
}
