'use client'
import { useActionState, useState } from 'react'
import type { Opt, SubOpt } from '@/lib/infra'
import { addComment, createTicket, otpAction, type OtpState, type TicketState } from '@/app/infra-actions'

const START: OtpState = { step: 'target' }

export function OtpForm({ slug, domain }: { slug: string; domain?: string | null }) {
  const [s, action, pending] = useActionState(otpAction, START)
  const company = Boolean(slug)
  return (
    <form action={action} className="pt-card" aria-live="polite">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="step" value={s.step} />
      {s.step === 'target' ? (
        <>
          <h2>Connexion</h2>
          <p className="pt-muted">{company ? `Saisissez votre adresse e-mail professionnelle${domain ? ` (@${domain})` : ''}. Un code à 6 chiffres vous est envoyé par e-mail.` : 'Saisissez votre numéro WhatsApp. Nous vous envoyons un code à 6 chiffres.'}</p>
          <label htmlFor="otp-target">{company ? 'Adresse e-mail professionnelle' : 'Numéro WhatsApp'}</label>
          <input id="otp-target" name="target" type={company ? 'email' : 'tel'} required autoComplete={company ? 'email' : 'tel'} inputMode={company ? 'email' : 'tel'} placeholder={company ? `prenom@${domain || 'entreprise.com'}` : '07 00 00 00 00'} />
        </>
      ) : (
        <>
          <h2>Saisissez votre code</h2>
          <input type="hidden" name="target" value={s.target} />
          <label htmlFor="otp-code">Code reçu</label>
          <input id="otp-code" name="code" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="000000" autoFocus className="pt-code" />
        </>
      )}
      {s.message && <p role="status" className={s.error ? 'pt-msg err' : 'pt-msg'}>{s.message}</p>}
      <button type="submit" className="pt-btn" disabled={pending}>{pending ? 'Un instant…' : s.step === 'target' ? 'Recevoir mon code' : 'Me connecter'}</button>
      {s.step === 'code' && <button type="button" className="pt-link" onClick={() => window.location.reload()}>Changer d’identifiant ou redemander un code</button>}
    </form>
  )
}

const NONE: TicketState = {}
const ICONS: Record<string, string> = {
  assistance: 'M12 21a9 9 0 1 0-9-9M12 17v.01M9.6 9.5a2.6 2.6 0 0 1 4.9 1c0 1.7-2.5 2-2.5 3.5',
  maintenance: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z',
  incident: 'M12 3 2 20h20L12 3zM12 10v4M12 17v.01',
  information: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8v.01',
  videosurveillance: 'M3 8h12v8H3zM15 11l6-3v8l-6-3',
}

export function TicketForm({ kinds, hints, options, askName }: { kinds: Record<string, string>; hints: Record<string, string>; options: Opt[]; askName: boolean }) {
  const [s, action, pending] = useActionState(createTicket, NONE)
  const [kind, setKind] = useState(Object.keys(kinds)[0])
  const [optId, setOptId] = useState('')
  const [subId, setSubId] = useState('')
  const [subject, setSubject] = useState('')
  const [prio, setPrio] = useState('normale')
  const opts = options.filter((o) => o.kind === kind)
  const opt = opts.find((o) => o.id === optId)
  const sub = opt?.subs.find((x) => x.id === subId)
  const pickKind = (k: string) => { setKind(k); setOptId(''); setSubId('') }
  const pickOpt = (o: Opt) => { setOptId(o.id); setSubId(''); if (!o.subs.length) setSubject((v) => v || o.label) }
  const pickSub = (x: SubOpt) => { setSubId(x.id); setPrio(x.priority); setSubject(x.label) }
  const hint = sub?.hint || opt?.hint
  return (
    <form action={action} className="pt-card">
      <h2>Nouvelle demande</h2>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="option" value={optId} />
      <input type="hidden" name="suboption" value={subId} />
      <fieldset className="pt-kinds">
        <legend>1. De quoi s’agit-il ?</legend>
        {Object.entries(kinds).map(([k, l]) => (
          <button type="button" key={k} className={`pt-kind${kind === k ? ' on' : ''}`} aria-pressed={kind === k} onClick={() => pickKind(k)}><span className="pt-kico" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={ICONS[k] ?? ICONS.assistance} /></svg></span><span><b>{l}</b><small>{hints[k]}</small></span></button>
        ))}
      </fieldset>
      {opts.length > 0 && (
        <fieldset className="pt-opts">
          <legend>2. Précisez votre besoin</legend>
          {opts.map((o) => (
            <button type="button" key={o.id} className={`pt-opt${optId === o.id ? ' on' : ''}`} aria-pressed={optId === o.id} onClick={() => pickOpt(o)}><b>{o.label}</b>{o.description && <small>{o.description}</small>}</button>
          ))}
        </fieldset>
      )}
      {opt && opt.subs.length > 0 && (
        <fieldset className="pt-subs">
          <legend>3. Quel est le cas précis ?</legend>
          {opt.subs.map((x) => (
            <button type="button" key={x.id} className={`pt-sub${subId === x.id ? ' on' : ''}`} aria-pressed={subId === x.id} onClick={() => pickSub(x)}>{x.label}</button>
          ))}
        </fieldset>
      )}
      {askName && <><label htmlFor="t-name">Votre nom *</label><input id="t-name" name="name" required maxLength={120} autoComplete="name" /></>}
      <label htmlFor="t-subject">Sujet *</label>
      <input id="t-subject" name="subject" required maxLength={200} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Ex. : la caméra de l’entrée n’enregistre plus" />
      <label htmlFor="t-desc">Description *</label>
      <textarea id="t-desc" name="description" rows={5} required maxLength={5000} placeholder={hint || 'Ce qui se passe, depuis quand, sur quel équipement ou quel site…'} />
      <label htmlFor="t-prio">Urgence</label>
      <select id="t-prio" name="priority" value={prio} onChange={(e) => setPrio(e.target.value)}><option value="basse">Pas pressé</option><option value="normale">Normale</option><option value="haute">Importante : cela bloque une partie du travail</option><option value="urgente">Urgente : tout est arrêté</option></select>
      {s.message && <p role="alert" className="pt-msg err">{s.message}</p>}
      <button type="submit" className="pt-btn" disabled={pending}>{pending ? 'Envoi…' : 'Envoyer ma demande'}</button>
    </form>
  )
}

export function CommentForm({ id }: { id: string }) {
  const [s, action, pending] = useActionState(addComment, NONE)
  return (
    <form action={action} className="pt-card" key={s.ok ? 'sent' : 'edit'}>
      <input type="hidden" name="id" value={id} />
      <label htmlFor="c-body">Ajouter un message</label>
      <textarea id="c-body" name="body" rows={3} required maxLength={3000} placeholder="Une précision, une réponse au technicien…" />
      {s.message && <p role={s.ok ? 'status' : 'alert'} className={s.ok ? 'pt-msg' : 'pt-msg err'}>{s.message}</p>}
      <button type="submit" className="pt-btn" disabled={pending}>{pending ? 'Envoi…' : 'Envoyer'}</button>
    </form>
  )
}
