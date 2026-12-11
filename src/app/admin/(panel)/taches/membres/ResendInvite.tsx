'use client'
import { useActionState } from 'react'
import { resendInvite } from '@/app/tasks-actions'
import type { FormState } from '@/app/actions'

const init: FormState & { link?: string } = { ok: false, message: '' }
export default function ResendInvite({ id }: { id: string }) {
  const [state, action, pending] = useActionState(resendInvite, init)
  return (
    <form action={action} className="stack" style={{ gap: 4 }}>
      <input type="hidden" name="id" value={id} />
      <button className="btn small" type="submit" disabled={pending}>{pending ? 'Envoi…' : 'Renvoyer par e-mail'}</button>
      {state.message && <span role="status" className={state.ok ? 'muted' : 'errtxt'} style={{ fontSize: 12 }}>{state.message}{state.link && <> <input readOnly value={state.link} onFocus={(e) => e.currentTarget.select()} aria-label="Lien" style={{ width: 180 }} /></>}</span>}
    </form>
  )
}
