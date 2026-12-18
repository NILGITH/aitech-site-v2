import { requirePerm } from '@/lib/access'
import { getMailSignature, getSignature, getStamp } from '@/lib/stamp'
import CachetForm, { MailSignatureForm, SignatureForm } from './CachetForm'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Cachet des documents' }

export default async function Cachet() {
  await requirePerm('parametres.cachet')
  const url = await getStamp()
  const sig = await getSignature()
  const mailSig = await getMailSignature()
  return (
    <div className="stack" style={{ gap: 24 }}>
      <h1 className="h2">Cachet des documents</h1>
      <p className="muted" style={{ maxWidth: 780 }}>L’image du cachet de AITECH Côte d’Ivoire apparaît sur les devis et les proformas, dans le bloc de signature. Utilisez de préférence un PNG à fond transparent, de 600 px de large environ.</p>
      <CachetForm value={url ?? ''} />
      <h2 className="h3">Signature du DG sur les courriers</h2>
      <p className="muted" style={{ maxWidth: 780 }}>Ajoutée avec le cachet, uniquement sur les courriers que le DG a validés.</p>
      <SignatureForm value={sig} />
      <h2 className="h3">Signature des e-mails de prospection</h2>
      <p className="muted" style={{ maxWidth: 780 }}>Cette image s’affiche à la fin du contenu de chaque e-mail envoyé depuis le CRM (E-mails de prospection). Une image de 600 px de large environ convient ; elle est réduite si elle dépasse la largeur du message.</p>
      <MailSignatureForm value={mailSig ?? ''} />
    </div>
  )
}
