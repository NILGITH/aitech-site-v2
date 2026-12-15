'use client'
import SpamGuard from './SpamGuard'
import PayButton from './PayButton'
import { useActionState, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createOrder, submitCartQuote, submitQuote, type FormState } from '@/app/actions'
import Link from 'next/link'
import { readCart, writeCart } from './cart'
import { discountOf, formatXof, priceOf } from '@/lib/format'
import type { Product } from '@/lib/data'
import { photo } from '@/lib/alt'

const init: FormState = { ok: false, message: '' }
function Notice({ state }: { state: FormState }) {
  if (!state.message) return null
  return <><p role="status" className={state.ok ? 'notice' : 'notice err'}>{state.message}</p>{state.pay && <PayButton pay={state.pay} />}</>
}

export type QuoteService = { slug: string; title: string; features: string[] }

export function QuoteForm({ challenge, services = [], preset }: { challenge?: string; services?: QuoteService[]; preset?: string }) {
  const [state, action, pending] = useActionState(submitQuote, init)
  const router = useRouter()
  // Demande enregistrée : le message reste 5 secondes, puis retour à l'accueil.
  useEffect(() => {
    if (!state.ok) return
    const t = setTimeout(() => router.push('/'), 5000)
    return () => clearTimeout(t)
  }, [state.ok, router])
  const [type, setType] = useState<'entreprise' | 'particulier'>('entreprise')
  const [service, setService] = useState(services.some((x) => x.slug === preset) ? preset! : '')
  const current = services.find((x) => x.slug === service)
  return (
    <form className="form" action={action}>
      <h2 className="h3">Votre demande de devis</h2>
      <input type="hidden" name="challenge" value={challenge ?? ''} />
      <fieldset className="qf-type">
        <legend>Vous êtes</legend>
        <label className={type === 'entreprise' ? 'on' : ''}><input type="radio" name="client_type" value="entreprise" checked={type === 'entreprise'} onChange={() => setType('entreprise')} /> Une entreprise ou une organisation</label>
        <label className={type === 'particulier' ? 'on' : ''}><input type="radio" name="client_type" value="particulier" checked={type === 'particulier'} onChange={() => setType('particulier')} /> Un particulier</label>
      </fieldset>
      <div className="two">
        <div className="field"><label htmlFor="q-name">Nom complet *</label><input id="q-name" name="name" required autoComplete="name" /></div>
        {type === 'entreprise' && <div className="field"><label htmlFor="q-company">Entreprise ou organisation *</label><input id="q-company" name="company" required autoComplete="organization" /></div>}
      </div>
      <div className="two">
        <div className="field"><label htmlFor="q-email">E-mail *</label><input id="q-email" name="email" type="email" required autoComplete="email" /></div>
        <div className="field"><label htmlFor="q-phone">Téléphone</label><input id="q-phone" name="phone" type="tel" autoComplete="tel" /></div>
      </div>
      <div className="field">
        <label htmlFor="q-service">Sujet de votre demande *</label>
        <select id="q-service" name="service" required value={service} onChange={(e) => setService(e.target.value)}>
          <option value="" disabled>Choisissez un service AITECH</option>
          {services.map((x) => <option key={x.slug} value={x.slug}>{x.title}</option>)}
          <option value="autre">Autre demande</option>
        </select>
      </div>
      {service === 'autre' && <div className="field"><label htmlFor="q-other">Précisez votre sujet *</label><input id="q-other" name="subject_other" required maxLength={120} /></div>}
      {current && current.features.length > 0 && (
        <fieldset className="qf-presta">
          <legend>Prestations qui vous intéressent</legend>
          <div>{current.features.map((f) => <label key={f}><input type="checkbox" name="prestations" value={f} /> {f}</label>)}</div>
        </fieldset>
      )}
      <div className="field"><label htmlFor="q-msg">Votre besoin en quelques mots *</label><textarea id="q-msg" name="message" rows={5} required placeholder="Contexte, nombre de postes ou de sites, délais souhaités…" /></div>
      <SpamGuard />
      <Notice state={state} />
      {state.ok && <p className="muted" style={{ fontSize: 14 }}>Vous allez être redirigé vers l’accueil dans quelques secondes…</p>}
      <button className="btn" type="submit" disabled={pending} style={{ alignSelf: 'flex-start' }}>{pending ? 'Envoi…' : 'Envoyer la demande'}</button>
    </form>
  )
}

export function Shop({ products, online = false }: { products: Product[]; online?: boolean }) {
  const [cart, setCart] = useState<Record<string, number>>({})
  const [loaded, setLoaded] = useState(false)
  const [state, action, pending] = useActionState(createOrder, init)
  const [qstate, qaction, qpending] = useActionState(submitCartQuote, init)
  // Le panier est gardé dans le navigateur : lecture après l'affichage pour rester identique au rendu serveur.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setCart(readCart()); setLoaded(true) }, [])
  useEffect(() => { if (loaded) writeCart(cart) }, [cart, loaded])
  const shown = state.ok ? state : qstate
  const lines = products.filter((p) => cart[p.slug] > 0)
  const total = lines.reduce((s, p) => s + priceOf(p) * cart[p.slug], 0)
  const saved = lines.reduce((s, p) => s + (p.price_xof - priceOf(p)) * cart[p.slug], 0)
  const add = (slug: string, d: number) => setCart((c) => ({ ...c, [slug]: Math.max(0, Math.min(20, (c[slug] ?? 0) + d)) }))
  const done = state.ok || qstate.ok
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (done) setCart({}) }, [done])
  return (
    <div className="stack" style={{ gap: 48 }}>
      <div className="products">
        {products.map((p) => {
          const d = discountOf(p)
          const n = (p.gallery?.length ?? 0) + 1
          return (
            <article key={p.slug} className="product">
              <Link href={`/boutique/${p.slug}`} className="product-media" aria-label={`Voir les détails : ${p.name}`}>
                <img className="product-img" {...photo(p.image_url || '/images/tech.jpg', '(max-width: 760px) 90vw, 30vw')} alt={p.name} loading="lazy" decoding="async" />
                {d > 0 && <span className="promo-badge">−{d} %</span>}
                {n > 1 && <span className="photos-badge">{n} photos</span>}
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
                  <button type="button" className="btn small" onClick={() => add(p.slug, 1)}>{cart[p.slug] ? `Ajouter (${cart[p.slug]} au panier)` : 'Ajouter au panier'}</button>
                </div>
              </div>
            </article>
          )
        })}
      </div>
      <form className="form" action={action} id="panier" aria-live="polite">
        <h2 className="h3">Votre panier</h2>
        {lines.length === 0 ? <p className="muted">Votre panier est vide. Ajoutez un pack pour commander ou demander un devis.</p> : (
          <div className="log">
            {lines.map((p) => (
              <div key={p.slug}>
                <strong className="n" style={{ fontSize: 20 }}>{p.name}</strong>
                <span className="row" style={{ gap: 10 }}>
                  <button type="button" className="chip" style={{ minHeight: 44, padding: '0 16px' }} aria-label={`Retirer un ${p.name}`} onClick={() => add(p.slug, -1)}>−</button>
                  <span>{cart[p.slug]}</span>
                  <button type="button" className="chip" style={{ minHeight: 44, padding: '0 16px' }} aria-label={`Ajouter un ${p.name}`} onClick={() => add(p.slug, 1)}>+</button>
                </span>
                <span className="d" style={{ textAlign: 'right' }}>{discountOf(p) > 0 && <span className="price-old">{formatXof(p.price_xof * cart[p.slug])}</span>}{formatXof(priceOf(p) * cart[p.slug])}</span>
              </div>
            ))}
          </div>
        )}
        {saved > 0 && <p className="promo-note">Vous économisez {formatXof(saved)} grâce aux remises.</p>}
        <p className="h3">Total : {formatXof(total)}</p>
        <input type="hidden" name="cart" value={JSON.stringify(cart)} />
        <div className="two">
          <div className="field"><label htmlFor="o-name">Nom complet *</label><input id="o-name" name="name" required autoComplete="name" /></div>
          <div className="field"><label htmlFor="o-phone">Téléphone *</label><input id="o-phone" name="phone" type="tel" required autoComplete="tel" /></div>
        </div>
        <div className="two">
          <div className="field"><label htmlFor="o-email">E-mail *</label><input id="o-email" name="email" type="email" required autoComplete="email" /></div>
          <div className="field"><label htmlFor="o-company">Entreprise (pour un devis)</label><input id="o-company" name="company" autoComplete="organization" /></div>
        </div>
        <div className="field"><label htmlFor="o-note">Précisions pour le devis (facultatif)</label><textarea id="o-note" name="note" rows={3} maxLength={1000} placeholder="Quantités spéciales, délais, besoins particuliers…" /></div>
        <SpamGuard />
        <Notice state={shown} />
        {!done && (
          <>
            <div className="cart-choice">
              <p className="muted"><strong>Demander un devis</strong> : vous recevez une offre chiffrée sous 24 h, sans engagement.</p>
              <p className="muted"><strong>{online ? 'Commander et payer' : 'Commander'}</strong> : {online ? 'paiement sécurisé par Mobile Money ou carte bancaire, juste après validation.' : 'votre commande est enregistrée, nous vous contactons pour le règlement.'}</p>
            </div>
            <div className="cart-actions">
              <button className="btn ghost" type="submit" formAction={qaction} formNoValidate={false} disabled={pending || qpending || lines.length === 0}>{qpending ? 'Envoi…' : 'Demander un devis'}</button>
              <button className="btn" type="submit" disabled={pending || qpending || lines.length === 0}>{pending ? 'Enregistrement…' : online ? 'Commander et payer' : 'Valider la commande'}</button>
            </div>
          </>
        )}
      </form>
    </div>
  )
}
