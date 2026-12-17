import Link from 'next/link'
import { requirePerm } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { setActionStatus } from '@/app/tasks-actions'
import StatusSelect, { type StatusOption } from '@/components/admin/StatusSelect'
import { ACTION_STATUS, AXES, shortDate, today } from '@/lib/tasks'

type Act = { n: number; axe: string; domaine: string; action: string; owner: string; starts: string; ends: string; deliverable: string; budget: number; priority: string; status: string }
const TONE: Record<string, StatusOption['tone']> = { 'À lancer': 'neutral', 'En cours': 'info', 'Terminé': 'ok', 'En retard': 'warn', 'Abandonné': 'off' }
const OPTIONS: StatusOption[] = ACTION_STATUS.map((s) => ({ value: s, label: s, tone: TONE[s] }))
const money = (n: number) => (n ? `${new Intl.NumberFormat('fr-FR').format(n).replace(/ /g, ' ')} FCFA` : '—')

export default async function Plan({ searchParams }: { searchParams: Promise<{ axe?: string; statut?: string }> }) {
  await requirePerm('taches_equipe.plan')
  const { axe, statut } = await searchParams
  const db = (await sessionClient())!
  const { data } = await db.from('task_actions').select('*').order('n')
  const all = (data ?? []) as Act[]
  const t = today()
  const rows = all.filter((a) => (!axe || a.axe === axe) && (!statut || a.status === statut))
  const count = (s: string) => all.filter((a) => a.status === s).length
  const overdue = all.filter((a) => a.ends < t && !['Terminé', 'Abandonné'].includes(a.status)).length
  const href = (p: { axe?: string; statut?: string }) => { const q = new URLSearchParams(); if (p.axe) q.set('axe', p.axe); if (p.statut) q.set('statut', p.statut); return `/admin/taches/plan${q.size ? `?${q}` : ''}` }
  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="a-head"><div><h1 className="h2">Plan d’action 2026-2027</h1><p>Les 49 actions du plan stratégique. À mettre à jour chaque lundi en réunion de pilotage : le statut s’enregistre dès que vous le changez.</p></div></div>
      <div className="tk-grid">
        {ACTION_STATUS.map((s) => <div className="tk-stat" key={s}><b>{count(s)}</b><span>{s.toLowerCase()}</span></div>)}
        <div className="tk-stat"><b>{overdue}</b><span>échéances dépassées non terminées</span></div>
      </div>
      <nav className="tk-tabs" aria-label="Filtrer par axe"><Link href={href({ statut })} aria-current={!axe ? 'page' : undefined}>Tous les axes</Link>{Object.entries(AXES).map(([k, v]) => <Link key={k} href={href({ axe: k, statut })} aria-current={axe === k ? 'page' : undefined}>{k} · {v}</Link>)}</nav>
      <nav className="tk-tabs" aria-label="Filtrer par statut"><Link href={href({ axe })} aria-current={!statut ? 'page' : undefined}>Tous les statuts</Link>{ACTION_STATUS.map((s) => <Link key={s} href={href({ axe, statut: s })} aria-current={statut === s ? 'page' : undefined}>{s}</Link>)}</nav>
      <div className="a-card scroll"><table className="table">
        <thead><tr><th>N°</th><th>Action</th><th>Responsable</th><th>Période</th><th>Livrable</th><th>Budget</th><th>Statut</th></tr></thead>
        <tbody>{rows.map((a) => (
          <tr key={a.n}><td>{a.n}</td>
            <td><strong>{a.action}</strong><br /><span className="muted" style={{ fontSize: 12 }}>{a.axe} · {AXES[a.axe] ?? a.domaine} · priorité {a.priority}</span></td>
            <td>{a.owner}</td>
            <td className="tk-nowrap">{shortDate(a.starts)} → {shortDate(a.ends)}{a.ends < t && !['Terminé', 'Abandonné'].includes(a.status) && <><br /><span className="tk-tag late">Échéance dépassée</span></>}</td>
            <td>{a.deliverable}</td><td className="tk-nowrap">{money(a.budget)}</td>
            <td><StatusSelect action={setActionStatus} id={String(a.n)} value={a.status} options={OPTIONS} label={`Statut de l’action ${a.n}`} /></td></tr>
        ))}
        {rows.length === 0 && <tr><td colSpan={7} className="a-empty">Aucune action ne correspond.</td></tr>}</tbody>
      </table></div>
    </div>
  )
}
