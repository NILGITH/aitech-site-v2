'use client'
import { useActionState } from 'react'
import { assignTask } from '@/app/tasks-actions'
import type { FormState } from '@/app/actions'

const init: FormState = { ok: false, message: '' }

export default function AssignForm({ people, due }: { people: { id: string; name: string }[]; due: string }) {
  const [state, action, pending] = useActionState(assignTask, init)
  return (
    <details className="a-card a-add">
      <summary className="a-row"><span className="a-add-ico" aria-hidden="true">+</span><span className="a-row-main"><strong>Confier une tâche à quelqu’un</strong><span>La personne la voit dans son espace et reçoit un message.</span></span></summary>
      <form action={action} className="tk-form" style={{ border: 0 }}>
        <div className="tk-two">
          <div className="field"><label htmlFor="as-user">Personne</label><select id="as-user" name="user_id" required defaultValue=""><option value="" disabled>Choisir…</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          <div className="field"><label htmlFor="as-due">À terminer pour le</label><input id="as-due" name="due" type="date" defaultValue={due} /></div>
        </div>
        <div className="field"><label htmlFor="as-title">Tâche</label><input id="as-title" name="title" required maxLength={200} /></div>
        <div className="field"><label htmlFor="as-detail">Consignes (facultatif)</label><textarea id="as-detail" name="detail" rows={2} maxLength={1000} /></div>
        {state.message && <p role="status" className={`notice${state.ok ? '' : ' err'}`}>{state.message}</p>}
        <button className="btn" type="submit" disabled={pending} style={{ alignSelf: 'flex-start' }}>{pending ? 'Envoi…' : 'Confier la tâche'}</button>
      </form>
    </details>
  )
}
