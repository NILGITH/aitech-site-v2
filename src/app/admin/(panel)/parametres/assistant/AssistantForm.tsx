'use client'
import { useActionState } from 'react'
import { saveAssistantSettings } from '@/app/tasks-actions'
import type { FormState } from '@/app/actions'

const init: FormState = { ok: false, message: '' }
export default function AssistantForm({ state, model }: { state: string | null; model: string }) {
  const [res, action, pending] = useActionState(saveAssistantSettings, init)
  return (
    <form action={action} className="tk-form" style={{ maxWidth: 640 }}>
      <div className="field"><label htmlFor="as-key">Clé API Anthropic</label>
        <input id="as-key" name="key" type="password" autoComplete="new-password" spellCheck={false} placeholder={state ? 'Laisser vide pour conserver' : 'sk-ant-…'} />
        <span className="keystate">Actuellement : {state ? <>enregistrée <b>{state}</b></> : 'non renseignée : l’assistant est désactivé'}</span></div>
      <div className="field"><label htmlFor="as-model">Modèle (facultatif)</label><input id="as-model" name="model" defaultValue={model} placeholder="claude-sonnet-5-5" /></div>
      {state && <label style={{ display: 'flex', gap: 6 }}><input type="checkbox" name="clear" /> Supprimer la clé enregistrée</label>}
      {res.message && <p role="status" className={res.ok ? 'notice' : 'notice err'}>{res.message}</p>}
      <button className="btn" type="submit" disabled={pending} style={{ alignSelf: 'flex-start' }}>{pending ? 'Enregistrement…' : 'Enregistrer'}</button>
    </form>
  )
}
