'use client'
import { useActionState } from 'react'
import { saveAssistantSettings } from '@/app/tasks-actions'
import type { FormState } from '@/app/actions'

const init: FormState = { ok: false, message: '' }
type S = { claude: string | null; gemini: string | null; deepseek: string | null; openai: string | null }
const ROWS: { id: keyof S; field: string; label: string; ph: string }[] = [
  { id: 'claude', field: 'key', label: '1. Claude (Anthropic), en priorité', ph: 'sk-ant-…' },
  { id: 'gemini', field: 'gemini', label: '2. Gemini (Google), en secours', ph: 'AIza…' },
  { id: 'deepseek', field: 'deepseek', label: '3. DeepSeek, en secours', ph: 'sk-…' },
  { id: 'openai', field: 'openai', label: '4. ChatGPT (OpenAI), en dernier secours', ph: 'sk-…' },
]
export default function AssistantForm({ state, model }: { state: S; model: string }) {
  const [res, action, pending] = useActionState(saveAssistantSettings, init)
  return (
    <form action={action} className="tk-form" style={{ maxWidth: 680 }}>
      {ROWS.map((r) => (
        <div className="field" key={r.id}><label htmlFor={`k-${r.id}`}>{r.label}</label>
          <input id={`k-${r.id}`} name={r.field} type="password" autoComplete="new-password" spellCheck={false} placeholder={state[r.id] ? 'Laisser vide pour conserver' : r.ph} />
          <span className="keystate">Actuellement : {state[r.id] ? <>enregistrée <b>{state[r.id]}</b></> : 'non renseignée'}</span>
          {state[r.id] && <label style={{ display: 'flex', gap: 6 }}><input type="checkbox" name={`clear_${r.field}`} /> Supprimer cette clé</label>}</div>
      ))}
      <div className="field"><label htmlFor="as-model">Modèle Claude (facultatif)</label><input id="as-model" name="model" defaultValue={model} placeholder="claude-sonnet-5-5" /></div>
      {res.message && <p role="status" className={res.ok ? 'notice' : 'notice err'}>{res.message}</p>}
      <button className="btn" type="submit" disabled={pending} style={{ alignSelf: 'flex-start' }}>{pending ? 'Enregistrement…' : 'Enregistrer'}</button>
    </form>
  )
}
