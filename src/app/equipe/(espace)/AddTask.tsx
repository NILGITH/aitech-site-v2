'use client'
import { useActionState } from 'react'
import { addMyTask } from '@/app/tasks-actions'
import type { FormState } from '@/app/actions'

const init: FormState = { ok: false, message: '' }

export default function AddTask() {
  const [state, action, pending] = useActionState(addMyTask, init)
  return (
    <details className="a-card a-add">
      <summary className="a-row"><span className="a-add-ico" aria-hidden="true">+</span><span className="a-row-main"><strong>Ajouter une tâche (aujourd’hui ou à une date)</strong></span></summary>
      <form action={action} className="tk-form" style={{ border: 0 }}>
        <div className="field"><label htmlFor="title">Tâche</label><input id="title" name="title" required maxLength={200} placeholder="Ex. Appeler le client X pour le devis" /></div>
        <div className="field"><label htmlFor="detail">Détail (facultatif)</label><textarea id="detail" name="detail" rows={2} maxLength={1000} /></div>
        <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
          <div className="field"><label htmlFor="date">Jour de réalisation (facultatif)</label><input id="date" name="date" type="date" /></div>
          <div className="field"><label htmlFor="due">Échéance (facultatif)</label><input id="due" name="due" type="date" /></div>
        </div>
        {state.message && <p role="status" className={`notice${state.ok ? '' : ' err'}`}>{state.message}</p>}
        <button className="btn" type="submit" disabled={pending} style={{ alignSelf: 'flex-start' }}>{pending ? 'Ajout…' : 'Ajouter'}</button>
      </form>
    </details>
  )
}
