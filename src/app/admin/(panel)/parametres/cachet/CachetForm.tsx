'use client'
import { useActionState } from 'react'
import ImageField from '@/components/ImageField'
import { saveMailSignature, saveSignature, saveStamp } from './actions'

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

export function SignatureForm({ value }: { value: { url: string; name: string; title: string } }) {
  const [state, action, pending] = useActionState(saveSignature, { ok: false, message: '' })
  return (
    <form action={action} className="form" style={{ maxWidth: 640 }}>
      <div className="field"><label htmlFor="sg-name">Nom du signataire (DG)</label><input id="sg-name" name="name" defaultValue={value.name} /></div>
      <div className="field"><label htmlFor="sg-title">Fonction</label><input id="sg-title" name="title" defaultValue={value.title} /></div>
      <ImageField id="signature" name="url" label="Image de la signature (PNG à fond transparent de préférence)" value={value.url} folder="cachet" />
      <button className="btn" type="submit" disabled={pending}>{pending ? 'Enregistrement…' : 'Enregistrer la signature'}</button>
      {state.message && <p role="status" className={state.ok ? 'notice' : 'notice err'}>{state.message}</p>}
    </form>
  )
}

export function MailSignatureForm({ value }: { value: string }) {
  const [state, action, pending] = useActionState(saveMailSignature, { ok: false, message: '' })
  return (
    <form action={action} className="form" style={{ maxWidth: 640 }}>
      <ImageField id="mail-signature" name="url" label="Image de signature des e-mails (logo, carte de visite, signature scannée)" value={value} folder="cachet" />
      <button className="btn" type="submit" disabled={pending}>{pending ? 'Enregistrement…' : 'Enregistrer la signature des e-mails'}</button>
      {state.message && <p role="status" className={state.ok ? 'notice' : 'notice err'}>{state.message}</p>}
    </form>
  )
}
