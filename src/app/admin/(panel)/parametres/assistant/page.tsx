import { requirePerm } from '@/lib/access'
import { decrypt, encryptionReady, mask } from '@/lib/payment'
import { sessionClient } from '@/lib/supabase'
import AssistantForm from './AssistantForm'

export default async function AssistantSettings() {
  await requirePerm('parametres')
  const db = (await sessionClient())!
  const { data: n } = await db.from('notification_settings').select('*').eq('id', 1).maybeSingle()
  const st = (v: unknown) => (typeof v === 'string' && v ? (mask(decrypt(v)) ?? 'illisible : clé de chiffrement modifiée') : null)
  const state = { claude: st(n?.anthropic_key_enc), gemini: st(n?.gemini_key_enc), deepseek: st(n?.deepseek_key_enc), openai: st(n?.openai_key_enc) }
  return (
    <div className="stack" style={{ gap: 24 }}>
      <h1 className="h2">Assistant IA</h1>
      <p className="muted" style={{ maxWidth: 780 }}>Le menu « Assistant Claude » de chaque espace répond aux questions de l’équipe (rédiger un message, préparer un rapport, un devis, une procédure) en connaissant son poste et ses tâches du jour. L’IA travaille aussi pour générer les tâches (projets, cahiers des charges, e-mails) et détailler les actions. Ordre d’utilisation : Claude, puis Gemini, puis DeepSeek, puis ChatGPT. Quand une IA atteint son quota ou tombe en panne, la suivante prend le relais automatiquement. Renseignez une ou plusieurs clés (une seule suffit pour démarrer). Les clés sont chiffrées en base et jamais renvoyées au navigateur. Chaque personne est limitée à 40 questions par jour.</p>
      {!encryptionReady() && <p className="warn" role="alert">La clé de chiffrement PAYMENT_ENCRYPTION_KEY n&apos;est pas configurée dans Vercel : la clé ne peut pas être enregistrée.</p>}
      <AssistantForm state={state} model={n?.anthropic_model ?? ''} />
    </div>
  )
}
