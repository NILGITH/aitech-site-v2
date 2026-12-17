import { requirePerm } from '@/lib/access'
import { getSignature, getStamp } from '@/lib/stamp'
import CachetForm, { SignatureForm } from './CachetForm'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Cachet des documents' }

export default async function Cachet() {
  await requirePerm('parametres.cachet')
  const url = await getStamp()
  const sig = await getSignature()
  return (
    <div className="stack" style={{ gap: 24 }}>
      <h1 className="h2">Cachet des documents</h1>
      <p className="muted" style={{ maxWidth: 780 }}>L’image du cachet de AITECH Côte d’Ivoire apparaît sur les devis et les proformas, dans le bloc de signature. Utilisez de préférence un PNG à fond transparent, de 600 px de large environ.</p>
      <CachetForm value={url ?? ''} />
      <h2 className="h3">Signature du DG sur les courriers</h2>
      <p className="muted" style={{ maxWidth: 780 }}>Ajoutée avec le cachet, uniquement sur les courriers que le DG a validés.</p>
      <SignatureForm value={sig} />
    </div>
  )
}
