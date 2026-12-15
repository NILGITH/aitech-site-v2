'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { CART_EVENT, readCart } from './cart'

/** Icône panier dans la barre du haut : visible dans la boutique, et partout dès qu'il y a un article. */
export default function HeaderCart() {
  const path = usePathname()
  const [count, setCount] = useState(0)
  const [bump, setBump] = useState(0)
  useEffect(() => {
    const read = () => { setCount(Object.values(readCart()).reduce((s, n) => s + n, 0)); setBump((b) => b + 1) }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    read()
    window.addEventListener(CART_EVENT, read); window.addEventListener('storage', read)
    return () => { window.removeEventListener(CART_EVENT, read); window.removeEventListener('storage', read) }
  }, [])
  if (count === 0 && !path.startsWith('/boutique')) return null
  return (
    <Link href="/boutique/panier" className={`nav-cart${count ? ' has' : ''}`} key={bump} aria-label={`Mon panier, ${count} article${count > 1 ? 's' : ''}`}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="9" cy="20" r="1.5" /><circle cx="18" cy="20" r="1.5" /><path d="M2 3h3l2.6 12.4a2 2 0 0 0 2 1.6h7.8a2 2 0 0 0 2-1.5L21 8H6" /></svg>
      {count > 0 && <b>{count}</b>}
    </Link>
  )
}
