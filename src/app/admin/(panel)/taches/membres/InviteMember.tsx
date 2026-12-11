'use client'
import { useActionState, useState } from 'react'
import { inviteMember } from '@/app/tasks-actions'
import type { FormState } from '@/app/actions'
import { POSTES } from '@/lib/tasks'

const init: FormState & { link?: string } = { ok: false, message: '' }

export default function InviteMember() {
  const [state, action, pending] = useActionState(inviteMember, init)
  const [copied, setCopied] = useState(false)
  return (
    <form action={action} className="tk-form" key={state.ok && !state.link ? 'ok' : 'f'}>
      <h2 className="h3" style={{ margin: 0 }}>Inviter un membre de l’équipe</h2>
      <p className="muted" style={{ margin: 0 }}>La personne reçoit un lien par e-mail en priorité (et par WhatsApp si vous saisissez son numéro) pour choisir son mot de passe, puis se connecte sur son espace avec son e-mail. Ses postes déterminent ses tâches et ses droits.</p>
      <div className="two">
        <div className="field"><label htmlFor="im-name">Nom complet</label><input id="im-name" name="full_name" autoComplete="off" /></div>
        <div className="field"><label htmlFor="im-email">E-mail *</label><input id="im-email" name="email" type="email" required autoComplete="off" /></div>
      </div>
      <div className="two">
        <fieldset className="field" style={{ border: 0, padding: 0 }}><legend style={{ fontWeight: 600 }}>Postes * (plusieurs possibles)</legend>
          <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>{Object.entries(POSTES).map(([k, v]) => <label key={k} style={{ display: 'flex', gap: 5, alignItems: 'center', fontSize: 13, marginRight: 10 }}><input type="checkbox" name="postes" value={k} />{v}</label>)}</div></fieldset>
        <div className="field"><label htmlFor="im-phone">WhatsApp (invitation et relances)</label><input id="im-phone" name="phone" inputMode="tel" placeholder="+225 07 …" autoComplete="off" /></div>
      </div>
      {state.message && <p role="status" className={state.ok ? 'notice' : 'notice err'}>{state.message}</p>}
      {state.link && (
        <div className="row" style={{ gap: 10 }}>
          <input readOnly value={state.link} aria-label="Lien d'invitation" style={{ flex: 1, minWidth: 220 }} onFocus={(e) => e.currentTarget.select()} />
          <button type="button" className="btn small dark" onClick={async () => { await navigator.clipboard.writeText(state.link!); setCopied(true) }}>{copied ? 'Lien copié' : 'Copier le lien'}</button>
        </div>
      )}
      <button className="btn" type="submit" disabled={pending} style={{ alignSelf: 'flex-start' }}>{pending ? 'Envoi…' : 'Envoyer l’invitation'}</button>
    </form>
  )
}
