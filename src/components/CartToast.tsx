'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { CART_EVENT, readCart } from './cart'

/** Après chaque ajout : bandeau « Ajouté au panier » avec le chemin direct vers le panier. */
export default function CartToast() {
  const [info, setInfo] = useState<{ name: string; count: number; id: number } | null>(null)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const on = (e: Event) => {
      const name = (e as CustomEvent<{ added?: string }>).detail?.added
      if (!name) return
      const count = Object.values(readCart()).reduce((s, n) => s + n, 0)
      setInfo({ name, count, id: Date.now() })
      clearTimeout(timer); timer = setTimeout(() => setInfo(null), 8000)
    }
    window.addEventListener(CART_EVENT, on)
    return () => { window.removeEventListener(CART_EVENT, on); clearTimeout(timer) }
  }, [])
  if (!info) return null
  return (
    <div className="cart-toast" role="status" key={info.id}>
      <span className="cart-toast-ico" aria-hidden="true">✓</span>
      <span className="cart-toast-text"><strong>{info.name}</strong> ajouté au panier<small>{info.count} article{info.count > 1 ? 's' : ''} dans votre panier</small></span>
      <Link href="/boutique/panier" className="btn small">Voir mon panier →</Link>
      <button type="button" className="cart-toast-x" aria-label="Fermer" onClick={() => setInfo(null)}>✕</button>
    </div>
  )
}
