import Link from 'next/link'
import { requirePerm } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { loadMembers, loadTeamDay } from '@/lib/teamdata'
import { addDays, clock, shortDate, dayScore, fmtNum, level, LEVEL_LABEL, longDate, metricPct, metricTarget, phaseOf, POSTES, postesLabel, relanceDay, today, type Report } from '@/lib/tasks'
import AssignForm from './AssignForm'
import RelanceButton from './RelanceButton'
import Trend, { type TrendPoint } from '@/components/Trend'
import { getWorkCal } from '@/lib/workcal-server'
import { dayNote, isWorkday, nextWorkday, prevWorkdayOf } from '@/lib/workcal'

type Goal = { id: string; label: string; v30: number; v90: number; v200: number; actual: number }

export default async function Team({ searchParams }: { searchParams: Promise<{ jour?: string }> }) {
  await requirePerm('taches_equipe.suivi')
  const { jour } = await searchParams
  const cal = await getWorkCal()
  const t = today()
  const day = jour && /^\d{4}-\d{2}-\d{2}$/.test(jour) && jour <= t ? jour : t
  const db = (await sessionClient())!
  const from14 = addDays(day, -13)
  const [{ members }, d, { data: goals }, { data: histRows }, { data: histReps }] = await Promise.all([
    loadMembers(db), loadTeamDay(db, day), db.from('task_goals').select('*').order('position'),
    db.from('task_instances').select('day, user_id, status, optional').gte('day', from14).lt('day', day),
    db.from('task_reports').select('day, user_id').gte('day', from14).lt('day', day),
  ])
  const ph = phaseOf(day, d.phases)
  const phase = ph?.phase ?? 1
  const jd = relanceDay(day, d.phases)
  const weekday = isWorkday(cal, day)
  const note = dayNote(cal, day)
  const rows = members.map((m) => {
    const tasks = d.tasks.filter((x) => x.user_id === m.user_id)
    const report = d.reports.find((r) => r.user_id === m.user_id) as Report | undefined
    const metrics = d.metrics.filter((x) => m.postes.includes(x.poste))
    const s = dayScore(tasks, report, metrics, phase)
    const late = d.late.filter((x) => x.user_id === m.user_id).length
    const blocked = tasks.filter((x) => x.status === 'bloque').length
    const opps = d.weekReports.filter((r) => r.user_id === m.user_id && r.opportunity).length
    const sent = d.relances.filter((r) => r.user_id === m.user_id).map((r) => r.kind)
    return { m, tasks, report, s, late, blocked, opps, sent, metrics }
  })
  const withTasks = rows.filter((r) => r.s.total > 0)
  const reports = rows.filter((r) => r.report).length
  const avg = withTasks.length ? Math.round(withTasks.reduce((n, r) => n + (r.s.taskPct ?? 0), 0) / withTasks.length) : null
  const blockers = rows.reduce((n, r) => n + r.blocked, 0) + d.reports.filter((r) => r.blockers).length
  const lateAll = rows.reduce((n, r) => n + r.late, 0)
  const phaseKey = phase <= 1 ? 'v30' : phase === 2 ? 'v90' : 'v200'
  // Tableau de bord : réalisation de l'équipe sur les 10 derniers jours ouvrés et par poste aujourd'hui
  const byDay = new Map<string, { done: number; total: number; reps: number }>()
  for (const h of (histRows ?? []) as { day: string; status: string; optional: boolean }[]) {
    if (h.optional) continue
    const x = byDay.get(h.day) ?? { done: 0, total: 0, reps: 0 }
    x.total += 1; if (h.status === 'fait') x.done += 1
    byDay.set(h.day, x)
  }
  for (const r of (histReps ?? []) as { day: string }[]) { const x = byDay.get(r.day) ?? { done: 0, total: 0, reps: 0 }; x.reps += 1; byDay.set(r.day, x) }
  const todayAgg = { done: withTasks.reduce((n, r) => n + r.s.done, 0), total: withTasks.reduce((n, r) => n + r.s.total, 0), reps: reports }
  byDay.set(day, todayAgg)
  const days10 = Array.from({ length: 14 }, (_, i) => addDays(day, i - 13)).filter((x) => isWorkday(cal, x)).slice(-10)
  const teamPoints: TrendPoint[] = days10.map((x) => { const v = byDay.get(x); return { label: shortDate(x).replace('.', '').slice(0, 7), pct: v && v.total ? Math.round((v.done / v.total) * 100) : null, hint: v ? `${v.done}/${v.total} tâches, ${v.reps} rapport${v.reps > 1 ? 's' : ''}` : undefined } })
  const reportPoints: TrendPoint[] = days10.map((x) => { const v = byDay.get(x); return { label: shortDate(x).replace('.', '').slice(0, 7), pct: v && members.length ? Math.round((v.reps / members.length) * 100) : null, hint: v ? `${v.reps}/${members.length} rapports` : undefined } })
  const postesToday = (Object.keys(POSTES) as (keyof typeof POSTES)[]).map((k) => {
    const rs = withTasks.filter((r) => r.m.postes.includes(k))
    return { k, n: rs.length, done: rs.reduce((n, r) => n + r.s.done, 0), total: rs.reduce((n, r) => n + r.s.total, 0) }
  }).filter((x) => x.n > 0)
  const people = rows.map((r) => ({ id: r.m.user_id, name: `${r.m.full_name || r.m.email} — ${postesLabel(r.m.postes)}` }))
  return (
    <div className="stack" style={{ gap: 22 }}>
      <div className="a-head">
        <div><h1 className="h2">Suivi de l’équipe</h1><p style={{ textTransform: 'capitalize' }}>{longDate(day)}{ph ? ` · ${ph.label}${jd ? ` · jour ${jd}` : ''}` : ''}</p>{note && <p><span className="tk-tag late" role="note">{note}</span></p>}</div>
        <div className="tk-sticky-day">
          <Link className="btn small" href={`/admin/taches?jour=${prevWorkdayOf(cal, addDays(day, -1))}`}>← Veille</Link>
          {day !== t && <Link className="btn small" href="/admin/taches">Aujourd’hui</Link>}
          {day < t && <Link className="btn small" href={`/admin/taches?jour=${(() => { const n = nextWorkday(cal, addDays(day, 1)); return n > t ? t : n })()}`}>Lendemain →</Link>}
        </div>
      </div>

      {members.length === 0 && <p className="notice err">Aucun membre n’a de poste. Invitez l’équipe depuis « Équipe et postes » (nom, e-mail, poste, WhatsApp).</p>}

      <div className="tk-grid">
        <div className="tk-stat"><b>{reports}/{members.length}</b><span>rapports du soir reçus</span></div>
        <div className="tk-stat"><b>{avg == null ? '—' : `${avg} %`}</b><span>tâches terminées (moyenne)</span></div>
        <div className="tk-stat"><b>{lateAll}</b><span>tâches en retard à rattraper</span></div>
        <div className="tk-stat"><b>{blockers}</b><span>blocages signalés</span></div>
      </div>

      <section className="tk-sec" aria-label="Tableau de bord de l’équipe">
        <h2 className="h3">Tableau de bord de l’équipe</h2>
        <div className="tk-two">
          <div className="stack" style={{ gap: 6 }}><strong>Tâches terminées par jour (% de l’équipe)</strong><Trend points={teamPoints} title="Tâches terminées par jour" /></div>
          <div className="stack" style={{ gap: 6 }}><strong>Rapports du soir reçus (% de l’équipe)</strong><Trend points={reportPoints} title="Rapports du soir reçus" /></div>
        </div>
        {postesToday.length > 0 && (
          <div className="tk-grid">{postesToday.map((x) => { const p = x.total ? Math.round((x.done / x.total) * 100) : null; return (
            <div key={x.k} className="tk-kpi"><span>{POSTES[x.k]} ({x.n})</span><b>{x.done}/{x.total}</b>{p == null ? null : <div className={`tk-bar ${level(p)}`} title={`${p} %`}><i style={{ width: `${Math.min(p, 100)}%` }} /></div>}</div>
          ) })}</div>
        )}
      </section>

      <div className="a-card scroll"><table className="table">
        <thead><tr><th>Personne</th><th>Tâches</th><th>Chiffres du jour</th><th>Rapport</th><th>Retard</th><th>Opportunités (7 j)</th><th></th></tr></thead>
        <tbody>
          {rows.map(({ m, s, report, late, blocked, opps, sent, metrics }) => (
            <tr key={m.user_id}>
              <td><Link href={`/admin/taches/equipe/${m.user_id}?jour=${day}`}><strong>{m.full_name || m.email}</strong></Link><br /><span className="muted">{postesLabel(m.postes)}</span></td>
              <td>{s.total ? <><span className={`tk-lv ${level(s.taskPct)}`} title={LEVEL_LABEL[level(s.taskPct)]}>{s.done}/{s.total}</span>{blocked > 0 && <span className="tk-tag bloque" style={{ marginLeft: 6 }}>{blocked} bloquée{blocked > 1 ? 's' : ''}</span>}</> : <span className="muted">Aucune</span>}</td>
              <td>{report && metrics.length ? <span style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>{metrics.map((x) => { const p = metricPct(report.metrics?.[x.id], metricTarget(x, phase)); return <span key={x.id} title={x.label}><span className={`tk-lv ${level(p)}`}>{fmtNum(report.metrics?.[x.id] ?? 0)}/{metricTarget(x, phase)}</span> <span className="muted" style={{ fontSize: 12 }}>{x.label.split(' (')[0].slice(0, 28)}</span></span> })}</span> : <span className="muted">—</span>}</td>
              <td>{!weekday ? <span className="muted">—</span> : report ? <><span className="tk-tag fait">Reçu {clock(report.submitted_at)}</span>{report.blockers && <><br /><span className="muted" style={{ fontSize: 12 }}>Blocage : {report.blockers.slice(0, 80)}</span></>}</> : <span className="tk-tag late">Manquant</span>}</td>
              <td>{late > 0 ? <span className="tk-tag late">{late}</span> : <span className="muted">0</span>}</td>
              <td>{opps}{opps === 0 && weekday ? <span className="muted"> · à relancer</span> : ''}</td>
              <td className="tk-nowrap">{weekday && day === t && <RelanceButton userId={m.user_id} name={m.full_name || m.email || ''} />}{sent.length > 0 && <span className="muted" style={{ fontSize: 12 }}>Déjà : {Array.from(new Set(sent)).join(', ')}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table></div>

      <AssignForm people={people} due={nextWorkday(cal, addDays(t, 1))} />

      <section className="tk-sec">
        <div className="a-head"><h2 className="h3">Objectifs de la phase : résultats cumulés</h2><Link className="linkbtn" href="/admin/taches/objectifs">Mettre à jour les résultats et les KPI</Link></div>
        <div className="a-card scroll"><table className="table">
          <thead><tr><th>Résultat</th><th>Réalisé</th><th>Objectif de la phase</th><th>Avancement</th></tr></thead>
          <tbody>{((goals ?? []) as Goal[]).map((g) => {
            const target = g[phaseKey as 'v30']
            const p = target ? Math.round((g.actual / target) * 100) : null
            return <tr key={g.id}><td>{g.label}</td><td><strong>{fmtNum(g.actual)}</strong></td><td>{fmtNum(target)}</td><td>{p == null ? <span className="muted">Pas d’objectif</span> : <div className={`tk-bar ${level(p)}`} title={`${p} %`}><i style={{ width: `${Math.min(p, 100)}%` }} /></div>}</td></tr>
          })}</tbody>
        </table></div>
      </section>
    </div>
  )
}
