import Link from 'next/link'
import LiveFilter from '@/components/admin/LiveFilter'
import { getAccess } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { shortDate } from '@/lib/tasks'
import NewProject from './NewProject'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Projets de développement' }
const ST: Record<string, string> = { planifie: 'Planifié', en_cours: 'En cours', suspendu: 'Suspendu', termine: 'Terminé' }

export default async function Projets({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const sp = await searchParams
  const a = (await getAccess())!
  const db = (await sessionClient())!
  const { data: ps } = await db.from('dev_projects').select('id, name, client, status, starts, ends, owner').eq('archived', false).order('created_at', { ascending: false })
  const { data: ts } = await db.from('task_instances').select('project_id, status').not('project_id', 'is', null).limit(5000)
  const stat = new Map<string, { n: number; done: number }>()
  for (const t of ts ?? []) { const s = stat.get(t.project_id) ?? { n: 0, done: 0 }; s.n++; if (t.status === 'fait') s.done++; stat.set(t.project_id, s) }
  const postes = a.postes?.length ? a.postes : a.poste ? [a.poste] : []
  const canCreate = a.permissions.includes('*') || a.permissions.includes('taches_equipe') || postes.some((p) => ['dg', 'dev_web', 'dev_mobile', 'devops'].includes(p))
  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="a-head"><div><h1 className="h2">Projets de développement</h1><p>Chaque projet reçoit son cahier des charges et sa liste de tâches avec les dates. Les tâches arrivent automatiquement dans la journée de chaque responsable. La direction voit tous les projets.</p></div></div>
      {sp.ok && <p className="g-ok" role="status">{sp.ok}</p>}
      {canCreate && <NewProject />}
      <LiveFilter placeholder="Rechercher un projet ou un client…">
      <div className="a-card"><div className="scroll"><table className="a-table">
        <thead><tr><th>Projet</th><th>Client</th><th>État</th><th>Période</th><th>Avancement</th></tr></thead>
        <tbody>
          {(ps ?? []).map((p) => { const s = stat.get(p.id) ?? { n: 0, done: 0 }; return (
            <tr key={p.id}><td><Link href={`/equipe/projets/${p.id}`}><strong>{p.name}</strong></Link></td><td>{p.client ?? '—'}</td><td>{ST[p.status]}</td>
              <td>{p.starts ? shortDate(p.starts) : '—'} → {p.ends ? shortDate(p.ends) : '—'}</td><td>{s.n ? `${s.done}/${s.n} tâches (${Math.round((100 * s.done) / s.n)} %)` : 'Aucune tâche'}</td></tr>) })}
          {!ps?.length && <tr><td colSpan={5}>Aucun projet pour le moment.</td></tr>}
        </tbody></table></div></div>
      </LiveFilter>
    </div>
  )
}
