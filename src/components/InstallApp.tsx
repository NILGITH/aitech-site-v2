'use client'
import { useEffect, useState, useSyncExternalStore } from 'react'

type Evt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

// L'événement d'installation n'est émis qu'une fois par chargement de page : on le garde au niveau du module
// pour qu'un composant affiché plus tard (après l'écran de bienvenue, par exemple) puisse encore l'utiliser.
let deferred: Evt | null = null
const subs = new Set<() => void>()
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as Evt; subs.forEach((f) => f()) })
  window.addEventListener('appinstalled', () => { deferred = null; subs.forEach((f) => f()) })
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})
}
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }
const KEY = 'pwa-later'
const WEEK = 24 * 3600 * 1000 // « Plus tard » : la fenêtre revient le lendemain

/** Petite fenêtre « Installer l'application » : le bouton ouvre la fenêtre d'installation du navigateur. */
export default function InstallApp({ title = 'Installer l’application' }: { className?: string; title?: string }) {
  const evt = useSyncExternalStore(subscribe, () => deferred, () => null)
  const [env, setEnv] = useState<{ ready: boolean; skip: boolean; ios: boolean }>({ ready: false, skip: true, ios: false })
  const [shown, setShown] = useState(false)
  useEffect(() => {
    let later = 0
    try { later = Number(localStorage.getItem(KEY) ?? 0) } catch { /* stockage indisponible */ }
    const standalone = window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as unknown as { standalone?: boolean }).standalone)
    const t = setTimeout(() => setEnv({ ready: true, skip: standalone || Date.now() - later < WEEK, ios: /iphone|ipad|ipod/i.test(navigator.userAgent) }), 0)
    const t2 = setTimeout(() => setShown(true), 2500)
    return () => { clearTimeout(t); clearTimeout(t2) }
  }, [])
  const close = () => { try { localStorage.setItem(KEY, String(Date.now())) } catch { /* stockage indisponible */ } setEnv((v) => ({ ...v, skip: true })) }
  if (!env.ready || env.skip || !shown || (!evt && !env.ios)) return null
  return (
    <div className="pwa-pop" role="dialog" aria-label={title}>
      <img src="/icon-192.png" alt="" width={44} height={44} />
      <div>
        <b>{title}</b>
        <p>{evt ? 'Ajoutez-la à votre écran d’accueil pour y accéder en un geste, comme une application.' : 'Touchez Partager, puis « Sur l’écran d’accueil ».'}</p>
        <div className="pwa-act">
          {evt && <button type="button" className="pwa-go" onClick={async () => { await evt.prompt(); deferred = null; subs.forEach((f) => f()) }}>Installer</button>}
          <button type="button" className="pwa-later" onClick={close}>{evt ? 'Plus tard' : 'Compris'}</button>
        </div>
      </div>
    </div>
  )
}
