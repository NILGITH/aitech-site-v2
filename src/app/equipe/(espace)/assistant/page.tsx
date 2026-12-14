import { getAccess } from '@/lib/access'
import { isPoste } from '@/lib/tasks'
import { aiConfigured, PROVIDERS } from '@/lib/ai'
import { sessionClient } from '@/lib/supabase'
import Chat from './Chat'
import Shell from './Shell'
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
  const names = PROVIDERS.filter((p) => active.includes(p.id)).map((p) => p.label)
  return (
    <div className="ai-page">
      <header className="ai-head">
        <div><h1 className="h2">Assistance IA</h1>
          <p>Rédaction, préparation de rendez-vous, procédures, rapports, code et pages web. L’assistant connaît votre poste et vos tâches du jour.</p></div>
        <div className="ai-chips" aria-label="État des IA">
          {names.length ? names.map((n, k) => <span key={n} className="ai-chip on" title={k === 0 ? 'IA utilisée en premier' : 'Prend le relais si la précédente atteint son quota'}>{k + 1}. {n}</span>) : <span className="ai-chip">Aucune IA activée : saisissez une clé dans Paramètres › Assistance IA</span>}
        </div>
      </header>
      <Shell hist={
        <div className="chat-hist" role="navigation" aria-label="Historique des discussions">
          <a className="btn small" href="/equipe/assistant">+ Nouvelle discussion</a>
          {list.length === 0 ? <p className="muted">Vos discussions seront conservées ici.</p> : (
            <ul>{list.map((x) => (
              <li key={x.id} className={x.id === current ? 'on' : ''}>
                <a href={`/equipe/assistant?c=${x.id}`}><span>{x.title}</span><small>{new Date(x.updated_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Africa/Abidjan' })}</small></a>
                <DeleteChat id={x.id} current={x.id === current} />
              </li>))}</ul>)}
        </div>}>
        <Chat key={current ?? 'new'} ideas={ideas} conversationId={current} initial={initial} />
      </Shell>
    </div>
  )
}
