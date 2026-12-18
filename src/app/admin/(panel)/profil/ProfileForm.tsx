'use client'
import { useActionState } from 'react'
import { updateMyProfile } from '@/app/staff-actions'
import { type FormState } from '@/app/actions'

const init: FormState = { ok: false, message: '' }

export default function ProfileForm({ name, email, reinit }: { name: string; email: string; reinit?: boolean }) {
  const [state, action, pending] = useActionState(updateMyProfile, init)
  return (
    <form action={action} className="me-grid" style={{ alignItems: 'start' }}>
      {reinit && <input type="hidden" name="reinit" value="1" />}
      <input type="hidden" name="username" value={email} autoComplete="username" />
      <section className="me-card">
        <h2>Mes informations</h2>
        <div className="field"><label htmlFor="pf-name">Nom affiché</label><input id="pf-name" name="full_name" defaultValue={name} autoComplete="name" /></div>
        <div className="field"><label htmlFor="pf-mail">E-mail de connexion</label><input id="pf-mail" value={email} readOnly disabled /></div>
        <p className="muted" style={{ fontSize: 13.5, margin: 0 }}>L’e-mail ne change pas ici : demandez à la direction de le modifier si besoin.</p>
      </section>
      <section className="me-card">
        <h2>Changer mon mot de passe</h2>
        {!reinit && <div className="field"><label htmlFor="pf-cur">Mot de passe actuel</label><input id="pf-cur" name="current" type="password" autoComplete="current-password" /></div>}
        <div className="two">
          <div className="field"><label htmlFor="pf-pw">Nouveau mot de passe</label><input id="pf-pw" name="password" type="password" minLength={10} autoComplete="new-password" /></div>
          <div className="field"><label htmlFor="pf-pw2">Confirmer</label><input id="pf-pw2" name="confirm" type="password" minLength={10} autoComplete="new-password" /></div>
        </div>
        <p className="muted" style={{ fontSize: 13.5, margin: 0 }}>Laissez vide pour garder le mot de passe actuel. 10 caractères minimum. Mot de passe oublié ? Déconnectez-vous puis utilisez « Mot de passe oublié » sur la page de connexion.</p>
      </section>
      <div style={{ gridColumn: '1 / -1' }}>
        {state.message && <p role="status" className={state.ok ? 'notice' : 'notice err'}>{state.message}</p>}
        <button className="btn" type="submit" disabled={pending}>{pending ? 'Enregistrement…' : 'Enregistrer'}</button>
      </div>
    </form>
  )
}
