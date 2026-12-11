import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getAccess } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { setProjectStatus } from '@/app/projects-actions'
import { shortDate } from '@/lib/tasks'
import Tools from './Tools'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Projet de développement' }
type T = { id: string; title: string; day: string; due: string | null; status: string; user_id: string; who: string }
const STA: Record<string, string> = { a_faire: 'À faire', en_cours: 'En cours', fait: 'Fait', bloque: 'Bloqué' }

export default async function Projet({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const a = (await getAccess())!
  const db = (await sessionClient())!
  const { data: p } = await db.from('dev_projects').select('*').eq('id', id).maybeSingle()
  if (!p) notFound()
  const [{ data: files }, { data: tasks }, { data: people }] = await Promise.all([
    db.from('dev_project_files').select('id, name, kind, created_at').eq('project_id', id).order('created_at', { ascending: false }),
    db.rpc('project_tasks', { p_project: id }),
    db.rpc('project_people'),
  ])
  const list = (tasks ?? []) as T[]
  const done = list.filter((t) => t.status === 'fait').length
  const late = list.filter((t) => t.status !== 'fait' && t.due && t.due < new Date().toISOString().slice(0, 10)).length
  const boss = a.permissions.includes('*') || a.permissions.includes('taches_equipe') || p.owner === a.user_id || (a.postes ?? []).includes('dg') || a.poste === 'dg'
  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="a-head"><div><p><Link href="/equipe/projets">← Tous les projets</Link></p><h1 className="h2">{p.name}</h1>
        <p>{p.client ? `Client : ${p.client} · ` : ''}{p.starts ? shortDate(p.starts) : '—'} → {p.ends ? shortDate(p.ends) : '—'}</p>{p.description && <p>{p.description}</p>}</div>
        <form action={setProjectStatus} className="tk-act"><input type="hidden" name="id" value={p.id} />
          <select name="status" defaultValue={p.status} aria-label="État du projet"><option value="planifie">Planifié</option><option value="en_cours">En cours</option><option value="suspendu">Suspendu</option><option value="termine">Terminé</option></select>
          <button className="btn small" type="submit">Enregistrer</button></form></div>
      <p><strong>{done}/{list.length}</strong> tâches faites{list.length ? ` (${Math.round((100 * done) / list.length)} %)` : ''}{late ? ` · ${late} en retard` : ''}</p>
      <Tools projectId={id} files={files ?? []} people={(people ?? []) as { id: string; name: string; email: string }[]} boss={boss} />
      <div className="a-card"><div className="scroll"><table className="a-table"><thead><tr><th>Tâche</th><th>Responsable</th><th>Début</th><th>Fin</th><th>État</th></tr></thead><tbody>
        {list.map((t) => (<tr key={t.id}><td>{t.title}</td><td>{t.who}</td><td>{shortDate(t.day)}</td><td>{t.due ? shortDate(t.due) : '—'}</td><td>{STA[t.status] ?? t.status}</td></tr>))}
        {!list.length && <tr><td colSpan={5}>Aucune tâche. Importez un fichier ou saisissez-les ci-dessus.</td></tr>}
      </tbody></table></div></div>
    </div>
  )
}
