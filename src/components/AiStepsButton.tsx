'use client'
import { useActionState } from 'react'
import { aiStepsTask } from '@/app/import-actions'
import type { FormState } from '@/app/actions'

const init: FormState = { ok: false, message: '' }
/** Demande à l'IA de découper la tâche en sous-tâches à cocher. */
export default function AiStepsButton({ id }: { id: string }) {
  const [res, action, pending] = useActionState(aiStepsTask, init)
  return (
    <form action={action} style={{ margin: '6px 0' }}>
      <input type="hidden" name="id" value={id} />
      <button className="btn small dark" type="submit" disabled={pending}>{pending ? 'L’IA prépare les sous-tâches…' : 'Proposer des sous-tâches (IA)'}</button>
      {res.message && <span role="status" className={res.ok ? 'notice' : 'notice err'} style={{ marginLeft: 8 }}>{res.message}</span>}
    </form>
  )
}
