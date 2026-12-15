'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { CART_EVENT, readCart } from './cart'
import { formatXof, priceOf } from '@/lib/format'
import type { Priced } from '@/lib/format'

type Item = Priced & { slug: string }

/** Bouton panier flottant : nombre d'articles et total, avec une petite secousse à chaque ajout. */
export default function CartButton({ items }: { items: Item[] }) {
  const [cart, setCart] = useState<Record<string, number>>({})
  const [bump, setBump] = useState(0)
  useEffect(() => {
    const read = () => { setCart(readCart()); setBump((b) => b + 1) }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCart(readCart())
    window.addEventListener(CART_EVENT, read); window.addEventListener('storage', read)
    return () => { window.removeEventListener(CART_EVENT, read); window.removeEventListener('storage', read) }
  }, [])
  const count = items.reduce((s, p) => s + (cart[p.slug] ?? 0), 0)
  const total = items.reduce((s, p) => s + priceOf(p) * (cart[p.slug] ?? 0), 0)
  return (
    <Link href="/boutique/panier" className={`cart-fab${count ? ' has' : ''}`} key={bump} aria-label={`Voir mon panier, ${count} article${count > 1 ? 's' : ''}`}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="9" cy="20" r="1.5" /><circle cx="18" cy="20" r="1.5" /><path d="M2 3h3l2.6 12.4a2 2 0 0 0 2 1.6h7.8a2 2 0 0 0 2-1.5L21 8H6" /></svg>
      <span>{count > 0 ? formatXof(total) : 'Mon panier'}</span>
      {count > 0 && <b className="cart-count">{count}</b>}
    </Link>
  )
}
