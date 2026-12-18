'use client'
import { useEffect, useState } from 'react'

/** Bouton « Menu » : masque ou affiche tout le menu latéral. Le choix est gardé sur cet appareil. */
export default function NavToggle() {
  const [hidden, setHidden] = useState(false)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lecture du choix gardé sur l'appareil (localStorage) après hydratation
    try { const h = localStorage.getItem('nav-hidden') === '1'; setHidden(h); document.querySelector('.admin')?.classList.toggle('nav-hidden', h) } catch {}
  }, [])
  function toggle() {
    const h = !hidden; setHidden(h)
    document.querySelector('.admin')?.classList.toggle('nav-hidden', h)
    try { localStorage.setItem('nav-hidden', h ? '1' : '0') } catch {}
  }
  return (
    <button type="button" className="nav-toggle-bo no-print" onClick={toggle} aria-pressed={hidden} title={hidden ? 'Afficher le menu' : 'Masquer le menu'}>
      <span aria-hidden="true" />{hidden ? 'Afficher le menu' : 'Masquer le menu'}
    </button>
  )
}
