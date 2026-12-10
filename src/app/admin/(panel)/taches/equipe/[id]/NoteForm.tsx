'use client'
import { useActionState } from 'react'
import { saveDgNote } from '@/app/tasks-actions'
import type { FormState } from '@/app/actions'

const init: FormState = { ok: false, message: '' }

export default function NoteForm({ userId, day, note }: { userId: string; day: string; note: string }) {
  const [state, action, pending] = useActionState(saveDgNote, init)
  return (
    <form action={action} className="tk-form">
      <input type="hidden" name="user_id" value={userId} /><input type="hidden" name="day" value={day} />
      <div className="field"><label htmlFor="dg-note">Votre retour (félicitations, consigne, priorité de demain)</label><textarea id="dg-note" name="note" rows={2} defaultValue={note} maxLength={1000} /></div>
      {state.message && <p role="status" className={`notice${state.ok ? '' : ' err'}`}>{state.message}</p>}
      <button className="btn small" type="submit" disabled={pending} style={{ alignSelf: 'flex-start' }}>{pending ? 'Enregistrement…' : 'Enregistrer mon retour'}</button>
    </form>
  )
}
