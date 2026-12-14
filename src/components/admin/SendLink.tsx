'use client'
import { useActionState } from 'react'
import { sendAccessLink } from '@/app/tasks-actions'
import type { FormState } from '@/app/actions'

const init: FormState & { link?: string } = { ok: false, message: '' }

/** Renvoie le lien d'accès (invitation ou nouveau mot de passe) à un membre de l'équipe. */
export default function SendLink({ userId, label = 'Renvoyer le lien d’accès' }: { userId: string; label?: string }) {
  const [state, action, pending] = useActionState(sendAccessLink, init)
  return (
    <form action={action} className="stack" style={{ gap: 4 }}>
      <input type="hidden" name="user_id" value={userId} />
      <button className="btn small ghost" type="submit" disabled={pending} title="Envoie par e-mail un lien pour se connecter et choisir un mot de passe">{pending ? 'Envoi…' : label}</button>
      {state.message && <span role="status" className={state.ok ? 'muted' : 'errtxt'} style={{ fontSize: 12.5 }}>{state.message}{state.link && <> <input readOnly value={state.link} onFocus={(e) => e.currentTarget.select()} aria-label="Lien" style={{ width: 180 }} /></>}</span>}
    </form>
  )
}
