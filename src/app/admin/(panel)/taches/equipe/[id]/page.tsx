import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requirePerm } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { loadMembers } from '@/lib/teamdata'
import { addDays, clock, dayScore, fmtNum, level, LEVEL_LABEL, longDate, metricPct, metricTarget, phaseOf, POSTES, postesLabel, shortDate, STATUS, today, type Metric, type Phase, type Report, type Task } from '@/lib/tasks'
import NoteForm from './NoteForm'

export default async function Person({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ jour?: string }> }) {
  await requirePerm('taches_equipe.suivi')
  const { id } = await params
  const { jour } = await searchParams
  const t = today()
  const day = jour && /^\d{4}-\d{2}-\d{2}$/.test(jour) && jour <= t ? jour : t
  const db = (await sessionClient())!
  const { members, all } = await loadMembers(db)
  const person = all.find((m) => m.user_id === id)
  if (!person) notFound()
  const m = members.find((x) => x.user_id === id)
  if (m) await db.rpc('tasks_ensure_all', { p_day: day })
  const from = addDays(day, -13)
  const [{ data: phases }, { data: tasks }, { data: late }, { data: reps }, { data: hist }, { data: relances }, { data: metrics }] = await Promise.all([
    db.from('task_phases').select('*').order('phase'),
    db.from('task_instances').select('*').eq('user_id', id).eq('day', day).order('time_slot', { nullsFirst: false }).order('created_at'),
    db.from('task_instances').select('*').eq('user_id', id).lt('day', day).gte('day', from).neq('status', 'fait').eq('optional', false).or('freq.is.null,freq.neq.quotidien').order('day'),
    db.from('task_reports').select('*').eq('user_id', id).gte('day', from).lte('day', day).order('day', { ascending: false }),
    db.from('task_instances').select('day, status, optional').eq('user_id', id).gte('day', from).lte('day', day),
    db.from('task_relances').select('day, kind, sent_at, detail').eq('user_id', id).order('sent_at', { ascending: false }).limit(12),
    m ? db.from('task_metrics').select('*').in('poste', m.postes).order('position') : Promise.resolve({ data: [] }),
  ])
  const phase = phaseOf(day, (phases ?? []) as Phase[])?.phase ?? 1
  const mt = (metrics ?? []) as Metric[]
  const T = (tasks ?? []) as Task[]
  const R = (reps ?? []) as Report[]
  const rep = R.find((r) => r.day === day) ?? null
  const sc = dayScore(T, rep, mt, phase)
  const days = Array.from(new Set((hist ?? []).map((h) => h.day as string))).sort().reverse()
  return (
    <div className="stack" style={{ gap: 22 }}>
      <div className="a-head">
        <div><Link href={`/admin/taches?jour=${day}`} className="linkbtn">← Suivi de l’équipe</Link><h1 className="h2">{person.full_name || person.email}</h1><p>{m ? postesLabel(m.postes) : 'Aucun poste associé'} · <span style={{ textTransform: 'capitalize' }}>{longDate(day)}</span></p></div>
        <div className="tk-sticky-day">
          <Link className="btn small" href={`/admin/taches/equipe/${id}?jour=${addDays(day, -1)}`}>← Veille</Link>
          {day < t && <Link className="btn small" href={`/admin/taches/equipe/${id}?jour=${addDays(day, 1)}`}>Lendemain →</Link>}
        </div>
      </div>
      <div className="tk-grid">
        <div className="tk-stat"><b>{sc.done}/{sc.total}</b><span>tâches terminées</span></div>
        <div className="tk-stat"><b>{sc.metricPct == null ? '—' : `${sc.metricPct} %`}</b><span>objectifs chiffrés atteints</span></div>
        <div className="tk-stat"><b>{(late ?? []).length}</b><span>tâches en retard</span></div>
        <div className="tk-stat"><b>{rep ? clock(rep.submitted_at) : '—'}</b><span>rapport du soir</span></div>
      </div>

      <section className="tk-sec">
        <h2 className="h3">Tâches du jour</h2>
        {T.length === 0 ? <p className="a-empty a-card">Aucune tâche ce jour-là.</p> : (
          <div className="a-card scroll"><table className="table"><thead><tr><th>Horaire</th><th>Tâche</th><th>État</th><th>Preuve et commentaire</th></tr></thead>
            <tbody>{T.map((x) => <tr key={x.id}><td className="tk-nowrap">{x.time_slot ?? '—'}</td><td>{x.title}{x.source === 'dg' && <span className="tk-tag dg" style={{ marginLeft: 6 }}>Confiée</span>}{x.optional && <span className="tk-tag" style={{ marginLeft: 6 }}>Facultatif</span>}</td>
              <td><span className={`tk-tag ${x.status}`}>{STATUS[x.status]}</span></td><td>{x.proof}{x.proof && x.comment ? ' · ' : ''}{x.comment}</td></tr>)}</tbody></table></div>
        )}
        {(late ?? []).length > 0 && <p className="tk-note"><strong>En retard :</strong> {(late as Task[]).map((x) => `${x.title} (${shortDate(x.day)})`).join(' · ')}</p>}
      </section>

      <section className="tk-sec">
        <h2 className="h3">Rapport du soir</h2>
        {!rep ? <p className="a-empty a-card">Pas de rapport reçu ce jour-là.</p> : (
          <div className="tk-form">
            {mt.map((x) => { const p = metricPct(rep.metrics?.[x.id], metricTarget(x, phase)); return <div className="tk-metric" key={x.id}><span><strong>{x.label}</strong><small className="muted">Objectif : {metricTarget(x, phase)}</small></span><strong style={{ textAlign: 'center' }}>{fmtNum(rep.metrics?.[x.id] ?? 0)}</strong><span className={`tk-lv ${level(p)}`}>{p == null ? '—' : `${p} %`}</span></div> })}
            <div className="tk-two">
              {([['Bilan', rep.summary], ['Blocages', rep.blockers], ['Priorités de demain', rep.tomorrow], ['Opportunité commerciale', rep.opportunity]] as const).map(([k, v]) => <div key={k}><strong>{k}</strong><p style={{ margin: '4px 0 0' }}>{v || <span className="muted">—</span>}</p></div>)}
            </div>
            <NoteForm userId={id} day={day} note={rep.dg_note ?? ''} />
          </div>
        )}
      </section>

      <section className="tk-sec">
        <h2 className="h3">14 derniers jours</h2>
        <div className="a-card scroll"><table className="table">
          <thead><tr><th>Jour</th><th>Tâches</th>{mt.map((x) => <th key={x.id}>{x.label.split(' (')[0]}</th>)}<th>Rapport</th></tr></thead>
          <tbody>{days.map((h) => {
            const rows = (hist ?? []).filter((x) => x.day === h && !x.optional); const done = rows.filter((x) => x.status === 'fait').length
            const tp = rows.length ? Math.round((done / rows.length) * 100) : null; const r = R.find((x) => x.day === h)
            return <tr key={h}><td className="tk-nowrap"><Link href={`/admin/taches/equipe/${id}?jour=${h}`}>{shortDate(h)}</Link></td><td><span className={`tk-lv ${level(tp)}`} title={LEVEL_LABEL[level(tp)]}>{done}/{rows.length}</span></td>
              {mt.map((x) => { const p = r ? metricPct(r.metrics?.[x.id], metricTarget(x, phase)) : null; return <td key={x.id}><span className={`tk-lv ${level(p)}`}>{r ? fmtNum(r.metrics?.[x.id] ?? 0) : '—'}</span></td> })}
              <td>{r ? 'Reçu' : <span className="tk-tag late">Manquant</span>}</td></tr>
          })}</tbody>
        </table></div>
      </section>

      {(relances ?? []).length > 0 && <p className="muted">Dernières relances : {(relances ?? []).map((r) => `${shortDate(r.day as string)} (${r.kind})`).join(' · ')}</p>}
    </div>
  )
}
