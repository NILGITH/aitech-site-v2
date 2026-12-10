'use client'
import { useActionState } from 'react'
import { sendRelance } from '@/app/tasks-actions'
import type { FormState } from '@/app/actions'

const init: FormState = { ok: false, message: '' }

export default function RelanceButton({ userId, name }: { userId: string; name: string }) {
  const [state, action, pending] = useActionState(sendRelance, init)
  return (
    <form action={action} className="tk-inline">
      <input type="hidden" name="user_id" value={userId} />
      <button className="btn small" type="submit" disabled={pending} aria-label={`Relancer ${name}`}>{pending ? 'Envoi…' : 'Relancer'}</button>
      {state.message && <span role="status" className={state.ok ? 'muted' : 'errtxt'} style={{ fontSize: 12 }}>{state.message}</span>}
    </form>
  )
}
