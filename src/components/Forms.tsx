'use client'
import SpamGuard from './SpamGuard'
import SuccessPopup from './SuccessPopup'
import { useActionState, useEffect, useState } from 'react'
import { createOrder, submitCartQuote, submitQuote, type FormState } from '@/app/actions'
import Link from 'next/link'
import { readCart, writeCart } from './cart'
import { discountOf, formatXof, priceOf } from '@/lib/format'
import type { Product } from '@/lib/data'
import { photo } from '@/lib/alt'

const init: FormState = { ok: false, message: '' }
export function Notice({ state }: { state: FormState }) {
  if (!state.message) return null
  if (state.ok) return <SuccessPopup message={state.message} pay={state.pay} />
  return <p role="status" className="notice err">{state.message}</p>
}

export type QuoteService = { slug: string; title: string; features: string[] }

export function QuoteForm({ challenge, services = [], preset }: { challenge?: string; services?: QuoteService[]; preset?: string }) {
  const [state, action, pending] = useActionState(submitQuote, init)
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

