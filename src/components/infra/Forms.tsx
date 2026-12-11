'use client'
import { useActionState } from 'react'
import { addComment, createTicket, otpAction, type OtpState, type TicketState } from '@/app/infra-actions'

const START: OtpState = { step: 'target' }

export function OtpForm({ slug }: { slug: string }) {
  const [s, action, pending] = useActionState(otpAction, START)
  const company = Boolean(slug)
  return (
    <form action={action} className="pt-card" aria-live="polite">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="step" value={s.step} />
      {s.step === 'target' ? (
        <>
          <h2>Connexion</h2>
          <p className="pt-muted">{company ? 'Saisissez le numéro WhatsApp ou l’e-mail enregistré pour votre entreprise. Votre code à 6 chiffres vous est envoyé par WhatsApp et par e-mail.' : 'Saisissez votre numéro WhatsApp. Nous vous envoyons un code à 6 chiffres.'}</p>
          <label htmlFor="otp-target">{company ? 'Numéro WhatsApp ou e-mail' : 'Numéro WhatsApp'}</label>
          <input id="otp-target" name="target" required autoComplete={company ? 'username' : 'tel'} inputMode={company ? 'text' : 'tel'} placeholder={company ? '07 00 00 00 00 ou nom@entreprise.com' : '07 00 00 00 00'} />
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
      {s.step === 'code' && <button type="button" className="pt-link" onClick={() => window.location.reload()}>Changer de numéro ou redemander un code</button>}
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

export function TicketForm({ kinds, hints, askName }: { kinds: Record<string, string>; hints: Record<string, string>; askName: boolean }) {
  const [s, action, pending] = useActionState(createTicket, NONE)
  return (
    <form action={action} className="pt-card">
      <h2>Nouvelle demande</h2>
      <fieldset className="pt-kinds">
        <legend>De quoi s’agit-il ?</legend>
        {Object.entries(kinds).map(([k, l], i) => (
          <label key={k}><input type="radio" name="kind" value={k} required defaultChecked={i === 0} /><span className="pt-kico" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={ICONS[k] ?? ICONS.assistance} /></svg></span><span><b>{l}</b><small>{hints[k]}</small></span></label>
        ))}
      </fieldset>
      {askName && <><label htmlFor="t-name">Votre nom *</label><input id="t-name" name="name" required maxLength={120} autoComplete="name" /></>}
      <label htmlFor="t-subject">Sujet *</label>
      <input id="t-subject" name="subject" required maxLength={200} placeholder="Ex. : la caméra de l’entrée n’enregistre plus" />
      <label htmlFor="t-desc">Description *</label>
      <textarea id="t-desc" name="description" rows={5} required maxLength={5000} placeholder="Ce qui se passe, depuis quand, sur quel équipement ou quel site…" />
      <label htmlFor="t-prio">Urgence</label>
      <select id="t-prio" name="priority" defaultValue="normale"><option value="basse">Pas pressé</option><option value="normale">Normale</option><option value="haute">Importante : cela bloque une partie du travail</option><option value="urgente">Urgente : tout est arrêté</option></select>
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
