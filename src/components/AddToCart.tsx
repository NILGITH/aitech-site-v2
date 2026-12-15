'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { readCart, writeCart } from './cart'

/** Boutons de la page produit : ajoute au panier gardé dans le navigateur. */
export default function AddToCart({ slug, name }: { slug: string; name: string }) {
  const router = useRouter()
  const [qty, setQty] = useState(1)
  const [added, setAdded] = useState(0)
  const put = () => { const c = readCart(); c[slug] = Math.min(20, (c[slug] ?? 0) + qty); writeCart(c, name); return c[slug] }
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="row" style={{ gap: 10, alignItems: 'center' }}>
        <button type="button" className="chip" style={{ minHeight: 44, padding: '0 16px' }} aria-label="Moins" onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
        <strong aria-live="polite">{qty}</strong>
        <button type="button" className="chip" style={{ minHeight: 44, padding: '0 16px' }} aria-label="Plus" onClick={() => setQty(Math.min(20, qty + 1))}>+</button>
      </div>
      <div className="prod-actions">
        <button type="button" className="btn" onClick={() => setAdded(put())}>Ajouter au panier</button>
        <button type="button" className="btn ghost" onClick={() => { put(); router.push('/boutique/panier') }}>Commander ou demander un devis</button>
      </div>
      {added > 0 && <p role="status" className="notice">{name} : {added} au panier. <Link href="/boutique/panier" className="link">Voir le panier</Link></p>}
    </div>
  )
}
