'use client'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import type { Product } from '@/lib/data'
import { discountOf, formatXof, priceOf } from '@/lib/format'
import { photo } from '@/lib/alt'
import { readCart, writeCart } from './cart'

type Sort = 'reco' | 'asc' | 'desc' | 'promo'

/** Vitrine : filtres par catégorie, recherche, tri, cartes animées. Le panier a sa propre page. */
export default function ShopGrid({ products }: { products: Product[] }) {
  const cats = useMemo(() => Array.from(new Set(products.map((p) => p.category))), [products])
  const [cat, setCat] = useState('')
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<Sort>('reco')
  const [flash, setFlash] = useState('')

  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    const l = products.filter((p) => (!cat || p.category === cat) && (!t || `${p.name} ${p.summary ?? ''} ${p.description}`.toLowerCase().includes(t)))
    if (sort === 'asc') l.sort((a, b) => priceOf(a) - priceOf(b))
    if (sort === 'desc') l.sort((a, b) => priceOf(b) - priceOf(a))
    if (sort === 'promo') l.sort((a, b) => discountOf(b) - discountOf(a))
    return l
  }, [products, cat, q, sort])

  const add = (slug: string) => {
    const c = readCart(); c[slug] = Math.min(20, (c[slug] ?? 0) + 1); writeCart(c)
    setFlash(slug); setTimeout(() => setFlash((f) => (f === slug ? '' : f)), 1400)
  }
  const promos = products.filter((p) => discountOf(p) > 0).length

  return (
    <div className="stack" style={{ gap: 28 }}>
      <div className="shop-bar">
        <div className="shop-chips" role="group" aria-label="Catégories">
          <button type="button" className="chip" aria-pressed={cat === ''} onClick={() => setCat('')}>Tout ({products.length})</button>
          {cats.map((c) => <button key={c} type="button" className="chip" aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>)}
        </div>
        <div className="shop-tools">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un produit…" aria-label="Rechercher un produit" />
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Trier">
            <option value="reco">Nos conseils</option>
            <option value="asc">Prix croissant</option>
            <option value="desc">Prix décroissant</option>
            {promos > 0 && <option value="promo">Plus fortes remises</option>}
          </select>
        </div>
      </div>

      {list.length === 0 ? <p className="muted">Aucun produit ne correspond. <button type="button" className="link" onClick={() => { setCat(''); setQ('') }}>Tout afficher</button></p> : (
        <div className="products" key={`${cat}|${sort}`}>
          {list.map((p, i) => {
            const d = discountOf(p)
            const n = (p.gallery?.length ?? 0) + 1
            const img2 = p.gallery?.[0]
            return (
              <article key={p.slug} className="product pcard" style={{ ['--i' as string]: Math.min(i, 12) }}>
                <Link href={`/boutique/${p.slug}`} className="product-media" aria-label={`Voir les détails : ${p.name}`}>
                  <img className="product-img" {...photo(p.image_url || '/images/tech.jpg', '(max-width: 760px) 90vw, 30vw')} alt={p.name} loading="lazy" decoding="async" />
                  {img2 && <img className="product-img alt" src={img2} alt="" loading="lazy" decoding="async" />}
                  {d > 0 && <span className="promo-badge">−{d} %</span>}
                  {n > 1 && <span className="photos-badge">{n} photos</span>}
                  <span className="peek">Voir les détails →</span>
                </Link>
                <div className="product-body">
                  <span className="tag">{p.category}</span>
                  <h2 className="h3">{p.name}</h2>
                  <p className="muted">{p.summary || p.description}</p>
                  {d > 0 && p.discount_label && <span className="promo-note">{p.discount_label}</span>}
                  <p className="price-line">
                    {d > 0 && <span className="price-old">{formatXof(p.price_xof)}</span>}
                    <span className="price">{new Intl.NumberFormat('fr-FR').format(priceOf(p))} <small>FCFA</small></span>
                  </p>
                  <div className="prod-actions">
                    <Link href={`/boutique/${p.slug}`} className="btn small ghost">Voir les détails</Link>
                    <button type="button" className={`btn small${flash === p.slug ? ' added' : ''}`} onClick={() => add(p.slug)}>{flash === p.slug ? '✓ Ajouté' : 'Ajouter au panier'}</button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
