'use client'
import { useActionState } from 'react'
import { acceptPublic } from '@/app/devis-actions'

export default function AcceptForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(acceptPublic, { ok: false, message: '' })
  return (
    <form action={action} className="form" style={{ maxWidth: 560, width: '100%', padding: 20, gap: 12 }}>
      <input type="hidden" name="token" value={token} />
      <h2 className="h3" style={{ fontSize: 20 }}>Donner votre bon pour accord</h2>
      <div className="field"><label htmlFor="acc-name">Votre nom et votre fonction</label><input id="acc-name" name="name" required maxLength={120} placeholder="ex. Awa Koné, Directrice générale" /></div>
      {state.message && <p role="status" className={state.ok ? 'notice' : 'notice err'}>{state.message}</p>}
      <button className="btn" type="submit" disabled={pending || state.ok} style={{ alignSelf: 'flex-start' }}>{pending ? 'Enregistrement…' : 'Bon pour accord'}</button>
    </form>
  )
}
