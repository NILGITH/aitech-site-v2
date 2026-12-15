'use client'
import Link from 'next/link'
import { useActionState, useEffect, useState } from 'react'
import { createOrder, submitCartQuote, type FormState } from '@/app/actions'
import type { Product } from '@/lib/data'
import { discountOf, formatXof, priceOf } from '@/lib/format'
import { photo } from '@/lib/alt'
import { readCart, writeCart } from './cart'
import SpamGuard from './SpamGuard'
import { Notice } from './Forms'

const init: FormState = { ok: false, message: '' }

/** Page panier : récapitulatif, quantités, puis devis ou commande avec paiement. */
export default function CartPage({ products, online }: { products: Product[]; online: boolean }) {
  const [cart, setCart] = useState<Record<string, number>>({})
  const [loaded, setLoaded] = useState(false)
  const [state, action, pending] = useActionState(createOrder, init)
  const [qstate, qaction, qpending] = useActionState(submitCartQuote, init)
  // Le panier est gardé dans le navigateur : lecture après l'affichage pour rester identique au rendu serveur.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setCart(readCart()); setLoaded(true) }, [])
  const done = state.ok || qstate.ok
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (done) { setCart({}); writeCart({}) } }, [done])
  const set = (slug: string, n: number) => setCart((c) => { const x = { ...c, [slug]: Math.max(0, Math.min(20, n)) }; writeCart(x); return x })

  const lines = products.filter((p) => cart[p.slug] > 0)
  const total = lines.reduce((s, p) => s + priceOf(p) * cart[p.slug], 0)
  const saved = lines.reduce((s, p) => s + (p.price_xof - priceOf(p)) * cart[p.slug], 0)
  const count = lines.reduce((s, p) => s + cart[p.slug], 0)
  const shown = state.ok ? state : qstate

  if (!loaded) return <div className="cart-skel" aria-hidden="true" />
  if (lines.length === 0 && !done) {
    return (
      <div className="cart-empty">
        <span className="cart-empty-ico" aria-hidden="true">🛒</span>
        <h2 className="h3">Votre panier est vide</h2>
        <p className="muted">Parcourez la boutique et ajoutez les packs qui vous intéressent.</p>
        <Link href="/boutique" className="btn">Découvrir la boutique</Link>
      </div>
    )
  }
  return (
    <form action={action} className="cart-layout" aria-live="polite">
      <input type="hidden" name="cart" value={JSON.stringify(cart)} />
      <div className="stack" style={{ gap: 18 }}>
        <ol className="cart-steps" aria-label="Étapes">
          <li className="on">1. Panier</li><li className="on">2. Vos coordonnées</li><li>3. Devis ou paiement</li>
        </ol>
        <ul className="cart-lines">
          {lines.map((p, i) => (
            <li key={p.slug} className="cart-line" style={{ ['--i' as string]: i }}>
              <Link href={`/boutique/${p.slug}`}><img {...photo(p.image_url || '/images/tech.jpg', '120px')} alt={p.name} loading="lazy" /></Link>
              <div className="cart-info">
                <Link href={`/boutique/${p.slug}`}><strong>{p.name}</strong></Link>
                <span className="muted">{p.category}</span>
                <span className="cart-unit">{discountOf(p) > 0 && <span className="price-old">{formatXof(p.price_xof)}</span>}{formatXof(priceOf(p))} <small>l’unité</small></span>
              </div>
              <div className="cart-qty">
                <button type="button" aria-label={`Retirer un ${p.name}`} onClick={() => set(p.slug, cart[p.slug] - 1)}>−</button>
                <span aria-live="polite">{cart[p.slug]}</span>
                <button type="button" aria-label={`Ajouter un ${p.name}`} onClick={() => set(p.slug, cart[p.slug] + 1)}>+</button>
              </div>
              <strong className="cart-sum">{formatXof(priceOf(p) * cart[p.slug])}</strong>
              <button type="button" className="cart-del" aria-label={`Supprimer ${p.name}`} onClick={() => set(p.slug, 0)}>✕</button>
            </li>
          ))}
        </ul>
        <Link href="/boutique" className="link">← Continuer mes achats</Link>
      </div>

      <aside className="cart-side">
        <h2 className="h3">Récapitulatif</h2>
        <dl className="cart-totals">
          <div><dt>Articles</dt><dd>{count}</dd></div>
          {saved > 0 && <div className="save"><dt>Remises</dt><dd>−{formatXof(saved)}</dd></div>}
          <div className="grand"><dt>Total</dt><dd>{formatXof(total)}</dd></div>
        </dl>
        <div className="field"><label htmlFor="o-name">Nom complet *</label><input id="o-name" name="name" required autoComplete="name" /></div>
        <div className="field"><label htmlFor="o-phone">Téléphone *</label><input id="o-phone" name="phone" type="tel" required autoComplete="tel" /></div>
        <div className="field"><label htmlFor="o-email">E-mail *</label><input id="o-email" name="email" type="email" required autoComplete="email" /></div>
        <div className="field"><label htmlFor="o-company">Entreprise (pour un devis)</label><input id="o-company" name="company" autoComplete="organization" /></div>
        <div className="field"><label htmlFor="o-note">Précisions pour le devis (facultatif)</label><textarea id="o-note" name="note" rows={3} maxLength={1000} placeholder="Délais, besoins particuliers…" /></div>
        <SpamGuard />
        <Notice state={shown} />
        {!done && (
          <div className="cart-cta">
            <button className="btn" type="submit" disabled={pending || qpending}>{pending ? 'Enregistrement…' : online ? 'Commander et payer' : 'Valider la commande'}</button>
            <button className="btn ghost" type="submit" formAction={qaction} disabled={pending || qpending}>{qpending ? 'Envoi…' : 'Demander un devis'}</button>
            <p className="muted" style={{ fontSize: 14 }}>{online ? 'Paiement sécurisé par Mobile Money ou carte bancaire.' : 'Nous vous contactons pour le règlement.'} Le devis est gratuit, sans engagement, sous 24 h ouvrées.</p>
          </div>
        )}
      </aside>
    </form>
  )
}
