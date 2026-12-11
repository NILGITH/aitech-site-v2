import { requirePerm } from '@/lib/access'
import { decrypt, encryptionReady, mask } from '@/lib/payment'
import { sessionClient } from '@/lib/supabase'
import AssistantForm from './AssistantForm'

export default async function AssistantSettings() {
  await requirePerm('parametres')
  const db = (await sessionClient())!
  const { data: n } = await db.from('notification_settings').select('anthropic_key_enc, anthropic_model').eq('id', 1).maybeSingle()
  const state = n?.anthropic_key_enc ? (mask(decrypt(n.anthropic_key_enc)) ?? 'illisible : clé de chiffrement modifiée') : null
  return (
    <div className="stack" style={{ gap: 24 }}>
      <h1 className="h2">Assistant Claude</h1>
      <p className="muted" style={{ maxWidth: 780 }}>Le menu « Assistant Claude » de chaque espace répond aux questions de l’équipe (rédiger un message, préparer un rapport, un devis, une procédure) en connaissant son poste et ses tâches du jour. Il utilise votre propre clé API Anthropic, créée sur console.anthropic.com. La clé est chiffrée en base et n’est jamais renvoyée au navigateur. Chaque personne est limitée à 40 questions par jour.</p>
      {!encryptionReady() && <p className="warn" role="alert">La clé de chiffrement PAYMENT_ENCRYPTION_KEY n&apos;est pas configurée dans Vercel : la clé ne peut pas être enregistrée.</p>}
      <AssistantForm state={state} model={n?.anthropic_model ?? ''} />
    </div>
  )
}
