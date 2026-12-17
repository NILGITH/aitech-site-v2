import { requirePerm } from '@/lib/access'
import { decrypt, encryptionReady, mask } from '@/lib/payment'
import { sessionClient } from '@/lib/supabase'
import AssistantForm from './AssistantForm'
import { msConfigured, msRedirect } from '@/lib/ms'

export default async function AssistantSettings() {
  await requirePerm('parametres.assistant')
  const db = (await sessionClient())!
  const { data: n } = await db.from('notification_settings').select('*').eq('id', 1).maybeSingle()
  const st = (v: unknown) => (typeof v === 'string' && v ? (mask(decrypt(v)) ?? 'illisible : clé de chiffrement modifiée') : null)
  const state = { claude: st(n?.anthropic_key_enc), gemini: st(n?.gemini_key_enc), deepseek: st(n?.deepseek_key_enc), openai: st(n?.openai_key_enc) }
  return (
    <div className="stack" style={{ gap: 24 }}>
      <h1 className="h2">Assistance IA</h1>
      <p className="muted" style={{ maxWidth: 780 }}>Le menu « Assistance IA » de chaque espace répond aux questions de l’équipe (rédiger un message, préparer un rapport, un devis, une procédure) en connaissant son poste et ses tâches du jour. L’IA travaille aussi pour générer les tâches (projets, cahiers des charges, e-mails) et détailler les actions. Ordre d’utilisation : Claude, puis Gemini, puis DeepSeek, puis ChatGPT. Quand une IA atteint son quota ou tombe en panne, la suivante prend le relais automatiquement. Renseignez une ou plusieurs clés (une seule suffit pour démarrer). Les clés sont chiffrées en base et jamais renvoyées au navigateur. Chaque personne est limitée à 40 questions par jour.</p>
      {!encryptionReady() && <p className="warn" role="alert">La clé de chiffrement PAYMENT_ENCRYPTION_KEY n&apos;est pas configurée dans Vercel : la clé ne peut pas être enregistrée.</p>}
      <AssistantForm state={state} model={n?.anthropic_model ?? ''} />
      <section className="a-card" style={{ padding: 14, maxWidth: 780 }}>
        <h2 className="h3">Connexion des e-mails Microsoft 365 / Outlook</h2>
        <p>État : <strong>{msConfigured() ? 'configurée' : 'non configurée'}</strong>. Pour que chaque employé connecte sa boîte Outlook en un clic (lecture seule) :</p>
        <ol>
          <li>Dans le portail Azure (entra.microsoft.com) : Applications › Inscriptions d’applications › Nouvelle inscription. Comptes de cet annuaire (ou multi-locataires).</li>
          <li>URI de redirection (Web) : <code>{msRedirect}</code></li>
          <li>Autorisations Microsoft Graph déléguées : <code>Mail.Read</code>, <code>User.Read</code>, <code>offline_access</code>.</li>
          <li>Certificats et secrets › Nouveau secret client. Saisissez vous-même dans Vercel (Settings › Environment Variables) : <code>MS_CLIENT_ID</code>, <code>MS_CLIENT_SECRET</code> et, si compte d’entreprise unique, <code>MS_TENANT</code> (identifiant de l’annuaire). Puis redéployez.</li>
        </ol>
      </section>
    </div>
  )
}
