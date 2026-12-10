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
      <p className="muted" style={{ margin: 0 }}>La personne reçoit un lien par e-mail (et par WhatsApp si vous saisissez son numéro) pour choisir son mot de passe, puis se connecte sur son espace avec son e-mail. Son poste détermine ses tâches et ses droits.</p>
      <div className="two">
        <div className="field"><label htmlFor="im-name">Nom complet</label><input id="im-name" name="full_name" autoComplete="off" /></div>
        <div className="field"><label htmlFor="im-email">E-mail *</label><input id="im-email" name="email" type="email" required autoComplete="off" /></div>
      </div>
      <div className="two">
        <div className="field"><label htmlFor="im-poste">Poste *</label>
          <select id="im-poste" name="poste" required defaultValue=""><option value="" disabled>Choisir un poste</option>{Object.entries(POSTES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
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
