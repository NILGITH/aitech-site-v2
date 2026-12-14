import { getAccess } from '@/lib/access'
import { isPoste } from '@/lib/tasks'
import { aiConfigured, PROVIDERS } from '@/lib/ai'
import { sessionClient } from '@/lib/supabase'
import Chat from './Chat'
import DeleteChat from './DeleteChat'
import type { Turn } from '@/app/tasks-actions'

export const metadata = { title: 'Assistance IA' }
const IDEAS: Record<string, string[]> = {
  dg: ['Prépare l’ordre du jour de la réunion du lundi', 'Rédige un message de relance pour un client qui n’a pas payé son acompte'],
  technicien: ['Donne-moi une checklist de diagnostic réseau Wi-Fi lent', 'Rédige un rapport d’intervention type'],
  devops: ['Propose une procédure de sauvegarde et de restauration testée', 'Explique comment surveiller la disponibilité d’un site'],
  dev_web: ['Aide-moi à découper une demande client en tâches', 'Écris une liste de contrôle avant mise en ligne'],
  dev_mobile: ['Propose une checklist de publication sur le Play Store', 'Rédige les cas de test d’un écran de connexion par OTP'],
  commercial: ['Écris un message WhatsApp de prise de rendez-vous pour une PME', 'Prépare les questions de découverte pour un audit informatique'],
  resp_com: ['Prépare la revue hebdomadaire du pipeline', 'Rédige une réponse à un appel d’offres : plan en 6 parties'],
  community: ['Propose 5 idées de publications LinkedIn sur la cybersécurité des PME', 'Rédige un texte de carrousel en 6 slides'],
  admin: ['Rédige un échéancier de relances J+7, J+15, J+30', 'Propose un modèle de tableau de bord financier mensuel'],
  cyber: ['Prépare un diagnostic cybersécurité flash en 10 questions', 'Résume les obligations d’une PME envers l’ARTCI en langage simple'],
}
export const dynamic = 'force-dynamic'
export default async function Assistant({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const { c } = await searchParams
  const a = (await getAccess())!
  const db = (await sessionClient())!
  const { data: convs } = await db.from('ai_conversations').select('id, title, updated_at').order('updated_at', { ascending: false }).limit(60)
  const list = (convs ?? []) as { id: string; title: string; updated_at: string }[]
  const current = c && list.some((x) => x.id === c) ? c : null
  let initial: Turn[] = []
  if (current) { const { data: m } = await db.from('ai_messages').select('role, content, provider').eq('conversation_id', current).order('created_at'); initial = ((m ?? []) as { role: 'user' | 'assistant'; content: string; provider: string | null }[]).map((x) => ({ role: x.role, content: x.content, provider: x.provider ?? undefined })) }
  const postes = (a.postes?.length ? a.postes : a.poste ? [a.poste] : []).filter(isPoste)
  const active = await aiConfigured()
  const ideas = Array.from(new Set(postes.flatMap((p) => IDEAS[p] ?? []))).slice(0, 6)
  if (ideas.length === 0) ideas.push('Aide-moi à rédiger mon rapport du soir', 'Rédige un e-mail professionnel de relance')
  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="a-head"><div><h1 className="h2">Assistance IA</h1><p>Posez vos questions de travail : rédaction, préparation de rendez-vous, procédures, rapports. L’assistant connaît votre poste et vos tâches du jour. Il peut aussi écrire du code, dessiner des images et des pages web.</p>
        <p className="muted">{active.length ? `IA actives, dans l’ordre d’utilisation : ${PROVIDERS.filter((p) => active.includes(p.id)).map((p) => p.label).join(', puis ')}. Si l’une atteint son quota, la suivante répond automatiquement.` : 'Aucune IA n’est encore activée : la direction doit saisir une clé dans Paramètres › Assistance IA.'}</p></div></div>
      <details className="a-card" style={{ padding: 12 }}><summary><strong>Bien l’utiliser</strong></summary>
        <ul><li>Donnez le contexte : client, secteur, objectif, délai.</li><li>Demandez un format : message WhatsApp de 5 lignes, tableau, liste d’étapes.</li><li>Relisez toujours avant d’envoyer : vérifiez les chiffres, les noms et les prix.</li><li>Ne collez jamais de mot de passe, de clé ni de données personnelles de clients.</li><li>Limite : 40 questions par jour et par personne.</li></ul></details>
      <div className="chat-layout">
        <div className="chat-hist" role="navigation" aria-label="Historique des discussions">
          <a className="btn small" href="/equipe/assistant">+ Nouvelle discussion</a>
          {list.length === 0 ? <p className="muted">Vos discussions seront conservées ici.</p> : (
            <ul>{list.map((x) => (
              <li key={x.id} className={x.id === current ? 'on' : ''}>
                <a href={`/equipe/assistant?c=${x.id}`}><span>{x.title}</span><small>{new Date(x.updated_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Africa/Abidjan' })}</small></a>
                <DeleteChat id={x.id} current={x.id === current} />
              </li>))}</ul>)}
        </div>
        <Chat key={current ?? 'new'} ideas={ideas} conversationId={current} initial={initial} />
      </div>
    </div>
  )
}
