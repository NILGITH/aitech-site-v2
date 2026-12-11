'use client'
import { useActionState } from 'react'
import { createProject } from '@/app/projects-actions'
import type { FormState } from '@/app/actions'

const init: FormState = { ok: false, message: '' }
export default function NewProject() {
  const [state, action, pending] = useActionState(createProject, init)
  return (
    <details className="a-card a-add">
      <summary className="a-row"><span className="a-add-ico" aria-hidden="true">+</span><span className="a-row-main"><strong>Nouveau projet de développement</strong></span></summary>
      <form action={action} className="tk-form" style={{ border: 0 }}>
        <div className="field"><label htmlFor="pn">Nom du projet</label><input id="pn" name="name" required maxLength={120} /></div>
        <div className="field"><label htmlFor="pc">Client</label><input id="pc" name="client" maxLength={120} /></div>
        <div className="field"><label htmlFor="pd">Description</label><textarea id="pd" name="description" rows={2} maxLength={1500} /></div>
        <div className="field"><label htmlFor="ps">Début prévu</label><input id="ps" name="starts" type="date" /></div>
        <div className="field"><label htmlFor="pe">Fin prévue</label><input id="pe" name="ends" type="date" /></div>
        {state.message && <p role="status" className="notice err">{state.message}</p>}
        <button className="btn" type="submit" disabled={pending} style={{ alignSelf: 'flex-start' }}>{pending ? 'Création…' : 'Créer le projet'}</button>
      </form>
    </details>
  )
}
