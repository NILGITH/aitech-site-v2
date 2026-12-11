'use client'
import { useActionState } from 'react'
import ImageField from '@/components/ImageField'
import { saveStamp } from './actions'

export default function CachetForm({ value }: { value: string }) {
  const [state, action, pending] = useActionState(saveStamp, { ok: false, message: '' })
  return (
    <form action={action} className="form" style={{ maxWidth: 640 }}>
      <ImageField id="stamp" name="url" label="Image du cachet" value={value} folder="cachet" />
      <button className="btn" type="submit" disabled={pending}>{pending ? 'Enregistrement…' : 'Enregistrer'}</button>
      {state.message && <p role="status" className={state.ok ? 'notice' : 'notice err'}>{state.message}</p>}
    </form>
  )
}
