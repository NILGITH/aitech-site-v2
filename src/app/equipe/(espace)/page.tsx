import Link from 'next/link'
import { redirect } from 'next/navigation'
import { can, getAccess } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { attachSteps, loadMyDay } from '@/lib/taskdata'
import { addDays, clock, dayScore, fmtNum, isPoste, isoDow, level, longDate, LEVEL_LABEL, metricPct, metricTarget, POSTES, postesLabel, relanceDay, shortDate, today, type Report, type Task } from '@/lib/tasks'
import TaskRow from '@/components/TaskRow'
import Trend, { type TrendPoint } from '@/components/Trend'
import ReportForm from './ReportForm'
import AddTask from './AddTask'
import Hub from './Hub'
import TransferAlert from '@/components/TransferAlert'
import Agenda from './Agenda'
import { msConfigured } from '@/lib/ms'
import { getWorkCal } from '@/lib/workcal-server'
import { dayNote, isWorkday } from '@/lib/workcal'

type Prio = { phase: number; label: string | null; priority: string; tasks: string | null; expected: string | null }
type Ind = { freq: string; label: string; target: string | null }
type Ritual = { id: string; title: string; when_text: string | null; who: string | null; agenda: string | null; days: string | null }
type Goal = { id: string; label: string; v0: number; v30: number; v90: number; v200: number; v2027: number; actual: number }

export default async function Space({ searchParams }: { searchParams: Promise<{ ms?: string }> }) {
  const { ms } = await searchParams
  const a = (await getAccess())!
  const db = (await sessionClient())!
  const cal = await getWorkCal()
  const day = today()
  const postes = (a.postes?.length ? a.postes : a.poste ? [a.poste] : []).filter(isPoste)
  const poste = postes[0] ?? null
  const d = await loadMyDay(db, a.user_id, postes, day)
  const phase = d.phase?.phase ?? 1
  const from = addDays(day, -13)
  const [{ data: prios }, { data: inds }, { data: rituals }, { data: goals }, { data: hist }, { data: reps }] = await Promise.all([
    postes.length ? db.from('task_phase_priorities').select('*').in('poste', postes).order('phase') : Promise.resolve({ data: [] }),
    postes.length ? db.from('task_indicators').select('*').in('poste', postes).order('position') : Promise.resolve({ data: [] }),
    db.from('task_rituals').select('*').order('position'),
    db.from('task_goals').select('*').order('position'),
    db.from('task_instances').select('day, status, optional').is('transferred_to', null).eq('user_id', a.user_id).gte('day', from).lt('day', day),
    db.from('task_reports').select('*').eq('user_id', a.user_id).gte('day', from).lt('day', day).order('day', { ascending: false }),
  ])
  const horizon = addDays(day, 62)
  const { data: ahead } = await db.from('task_instances').select('*').is('transferred_to', null).eq('user_id', a.user_id).gt('day', day).lte('day', horizon).order('day').order('time_slot', { nullsFirst: false }).order('created_at')
  const validator = can(a, 'courriers_valider')
  const { data: toValidate } = validator ? await db.from('letters').select('id, number, client_name, subject, requested_at').eq('status', 'a_valider').order('requested_at') : { data: [] }
  const { data: toSend } = validator ? await db.from('letters').select('id').eq('status', 'valide') : { data: [] }
  const { data: mailAcc } = await db.from('mail_accounts').select('email, host, provider, last_sync').maybeSingle()
  const byDay = new Map<string, Task[]>()
  for (const t of [...d.tasks, ...(await attachSteps(db, (ahead ?? []) as Task[]))]) byDay.set(t.day, [...(byDay.get(t.day) ?? []), t])
  const agDays = Array.from(byDay, ([date, ts]) => ({ date, count: ts.length, done: ts.filter((t) => t.status === 'fait').length })).sort((x, y) => x.date.localeCompare(y.date))
  const panels: Record<string, React.ReactNode> = {}
  for (const [date, ts] of byDay) panels[date] = <ul className="tk-list">{ts.map((t) => <TaskRow key={t.id} t={t} today={day} canLetter={can(a, 'courriers') || can(a, 'courriers_valider')} />)}</ul>
  const sc = dayScore(d.tasks, d.report, d.metrics, phase)
  const dow = isoDow(day)
  const todayRituals = ((rituals ?? []) as Ritual[]).filter((r) => r.days?.split(',').map(Number).includes(dow))
  const jd = relanceDay(day, d.phases)
  const pr = ((prios ?? []) as Prio[]).find((p) => p.phase === Math.min(phase, 3))
  const noon = new Date().getUTCHours() >= 12
  const open = d.tasks.filter((t) => t.status !== 'fait' && !t.optional).length
  const dgTasks = d.late.filter((t) => t.source === 'dg')
  const lateOther = d.late.filter((t) => t.source !== 'dg')
  const repMap = new Map(((reps ?? []) as Report[]).map((r) => [r.day, r]))
  const histDays = Array.from(new Set((hist ?? []).map((h) => h.day as string))).sort().reverse().slice(0, 7)
  const phaseKey = phase <= 1 ? 'v30' : phase === 2 ? 'v90' : 'v200'
  const first = (a.full_name || a.email).split(' ')[0]

  // Tableau de bord : réalisation des 14 derniers jours ouvrés (aujourd'hui compris), chiffres de la semaine et régularité des rapports
  const rowsByDay = new Map<string, { done: number; total: number }>()
  for (const h of (hist ?? []) as { day: string; status: string; optional: boolean }[]) {
    if (h.optional) continue
    const x = rowsByDay.get(h.day) ?? { done: 0, total: 0 }
    x.total += 1; if (h.status === 'fait') x.done += 1
    rowsByDay.set(h.day, x)
  }
  rowsByDay.set(day, { done: sc.done, total: sc.total })
  const trendDays = Array.from({ length: 14 }, (_, i) => addDays(day, i - 13)).filter((x) => isWorkday(cal, x))
  const points: TrendPoint[] = trendDays.map((x) => { const r = rowsByDay.get(x); return { label: shortDate(x).replace('.', '').slice(0, 7), pct: r && r.total ? Math.round((r.done / r.total) * 100) : null, hint: r ? `${r.done}/${r.total} tâches` : undefined } })
  const withData = points.filter((p) => p.pct != null) as { pct: number }[]
  const avg14 = withData.length ? Math.round(withData.reduce((n, p) => n + p.pct, 0) / withData.length) : null
  const monday = addDays(day, 1 - isoDow(day))
  const weekDays = Array.from({ length: isoDow(day) }, (_, i) => addDays(monday, i)).filter((x) => isWorkday(cal, x))
  const allReps = [...((reps ?? []) as Report[]), ...(d.report ? [d.report] : [])]
  const weekReps = allReps.filter((r) => r.day >= monday && r.day <= day)
  const weekMetrics = d.metrics.map((m) => {
    const elapsed = weekDays.filter((x) => x < day || weekReps.some((r) => r.day === x)).length
    const sum = weekReps.reduce((n, r) => n + (r.metrics?.[m.id] ?? 0), 0)
    const target = metricTarget(m, phase) * elapsed
    return { m, sum, target, pct: target ? metricPct(sum, target) : null }
  })
  const expected = trendDays.filter((x) => x < day && isWorkday(cal, x))
  const sentReps = expected.filter((x) => allReps.some((r) => r.day === x)).length
  const toDo = d.tasks.filter((t) => t.status !== 'fait' && !t.optional).length

  return (
    <div className="stack" style={{ gap: 26 }}>
      {(() => {
        const inc = [...d.tasks, ...d.late, ...((ahead ?? []) as Task[])].filter((t) => t.transfer_unseen)
        return inc.length > 0 ? <TransferAlert items={inc.map((t) => ({ id: t.id, title: t.title, by: t.transfer_by ?? '', note: t.transfer_note ?? '', day: t.day }))} /> : null
      })()}
      {validator && ((toValidate?.length ?? 0) > 0 || (toSend?.length ?? 0) > 0) && (
        <section className="notice" role="status" style={{ display: 'grid', gap: 6 }}>
          {(toValidate?.length ?? 0) > 0 && <>
            <strong>{toValidate!.length} courrier{toValidate!.length > 1 ? 's' : ''} en attente de votre validation</strong>
            <ul style={{ margin: 0, paddingLeft: 18 }}>{(toValidate as { id: string; number: string; client_name: string; subject: string }[]).slice(0, 5).map((l) => <li key={l.id}><Link href={`/equipe/courriers/${l.id}`}>{l.number}</Link> · {l.client_name}{l.subject ? ` · ${l.subject.slice(0, 70)}` : ''}</li>)}</ul>
          </>}
          {(toSend?.length ?? 0) > 0 && <span>{toSend!.length} courrier{toSend!.length > 1 ? 's' : ''} validé{toSend!.length > 1 ? 's' : ''} dont l’envoi est à refaire.</span>}
          <Link href="/equipe/courriers?vue=attente">Ouvrir les courriers en attente</Link>
        </section>
      )}
      <section className="tk-hero">
        <div>
          <h1>Bonjour {first}</h1>
          <p style={{ textTransform: 'capitalize' }}>{longDate(day)}</p>
          {dayNote(cal, day) && <p><span className="tk-tag late" role="note">{dayNote(cal, day)}</span></p>}
          <p>{postes.length ? postesLabel(postes) : a.role}{d.phase ? ` · ${d.phase.label}${jd ? ` (jour ${jd})` : ''}` : ''}</p>
        </div>
        <div className="row" style={{ gap: 18 }}>
          <div><strong style={{ fontSize: 22 }}>{sc.done}/{sc.total}</strong><p>tâches terminées</p></div>
          <div className="tk-ring" style={{ ['--p' as string]: sc.taskPct ?? 0 }} role="img" aria-label={`${sc.taskPct ?? 0} % des tâches terminées`}><span>{sc.taskPct ?? 0}%</span></div>
        </div>
      </section>

      <section className="tk-sec" id="tableau" aria-label="Tableau de bord">
        <h2 className="h3">Mon tableau de bord</h2>
        <div className="tk-grid">
          <div className="tk-stat"><b>{sc.global == null ? '—' : `${sc.global} %`}</b><span>avancement du jour (tâches + chiffres)</span></div>
          <div className="tk-stat"><b>{toDo}</b><span>tâche{toDo > 1 ? 's' : ''} restante{toDo > 1 ? 's' : ''} aujourd’hui</span></div>
          <div className="tk-stat"><b>{d.late.length}</b><span>à rattraper ({'<'} 14 jours)</span></div>
          <div className="tk-stat"><b>{avg14 == null ? '—' : `${avg14} %`}</b><span>réalisation moyenne sur 2 semaines</span></div>
          <div className="tk-stat"><b>{expected.length ? `${sentReps}/${expected.length}` : '—'}</b><span>rapports du soir envoyés (2 semaines)</span></div>
        </div>
        <div className="tk-two">
          <div className="stack" style={{ gap: 6 }}><strong>Tâches terminées par jour (%)</strong><Trend points={points} title="Tâches terminées par jour" /><p className="muted" style={{ margin: 0 }}>Vert : tout est fait · orange : 70 à 99 % · rouge : moins de 70 %.</p></div>
          <div className="stack" style={{ gap: 6 }}>
            <strong>Mes chiffres de la semaine</strong>
            {weekMetrics.length === 0 ? <p className="muted">Aucun indicateur chiffré pour votre poste.</p> : weekMetrics.map(({ m, sum, target, pct }) => (
              <div key={m.id} className="tk-kpi">
                <span>{m.label.split(' (')[0]}</span><b>{fmtNum(sum)}<small className="muted" style={{ fontSize: 13, fontWeight: 500 }}> / {fmtNum(target)}</small></b>
                {pct == null ? <span className="muted">Dès votre premier rapport</span> : <div className={`tk-bar ${level(pct)}`} title={`${pct} %`}><i style={{ width: `${Math.min(pct, 100)}%` }} /></div>}
              </div>
            ))}
          </div>
        </div>
      </section>

      {!poste && <p className="notice err">Aucun poste n’est encore associé à votre profil : la direction doit l’indiquer dans « Équipe et postes ». En attendant, vous pouvez ajouter vos propres tâches.</p>}

      {todayRituals.length > 0 && (
        <section className="tk-sec" id="rituels" aria-label="Rituels du jour">
          <h2 className="h3">Rendez-vous d’équipe aujourd’hui</h2>
          <div className="tk-chips">{todayRituals.map((r) => <span key={r.id} className="tk-chip" title={r.agenda ?? ''}>{r.title} · {r.when_text}</span>)}</div>
        </section>
      )}

      {(dgTasks.length > 0 || lateOther.length > 0) && (
        <section className="tk-sec" aria-label="À rattraper">
          <details className="a-late">
            <summary className="h3" style={{ cursor: 'pointer' }}>À rattraper ({dgTasks.length + lateOther.length}) <span className="muted" style={{ fontSize: 13, fontWeight: 500 }}>— afficher</span></summary>
            <ul className="tk-list" style={{ marginTop: 10 }}>{[...dgTasks, ...lateOther].map((t) => <TaskRow key={t.id} t={t} late today={day} canLetter={can(a, 'courriers') || can(a, 'courriers_valider')} />)}</ul>
          </details>
        </section>
      )}

      <section className="tk-sec" id="taches">
        <h2 className="h3">Mon agenda</h2>
        <Agenda today={day} days={agDays} panels={panels} cal={cal} />
        <AddTask />
      </section>

      <section className="tk-sec" id="importer" aria-label="Importer ou générer des tâches">
        <h2 className="h3">Importer ou générer des tâches</h2>
        <p className="muted">Depuis un fichier Excel, un document ou un e-mail analysé par l’IA, ou votre boîte Outlook. Rien n’est créé sans votre validation.</p>
        <Hub account={mailAcc ?? null} msReady={msConfigured()} msStatus={ms} />
      </section>

      {poste && dow <= 5 && (
        <section className="tk-sec" id="rapport">
          <h2 className="h3">Rapport du soir {noon && !d.report && <span className="tk-tag late">À envoyer avant 17 h 30</span>}</h2>
          <p className="muted">{open > 0 ? `Il reste ${open} tâche${open > 1 ? 's' : ''} à terminer ou à justifier. ` : 'Toutes vos tâches sont terminées. '}Saisissez vos chiffres du jour : ils sont comparés à l’objectif de la {d.phase?.label.split(' – ')[0].toLowerCase() ?? 'phase'}.</p>
          <ReportForm
            day={day}
            metrics={d.metrics.map((m) => ({ id: m.id, label: m.label, target: metricTarget(m, phase), proof: m.proof, value: d.report?.metrics?.[m.id] }))}
            initial={{ summary: d.report?.summary ?? '', blockers: d.report?.blockers ?? '', tomorrow: d.report?.tomorrow ?? '', opportunity: d.report?.opportunity ?? '' }}
            sentAt={d.report ? clock(d.report.submitted_at) : null}
            dgNote={d.report?.dg_note ?? null}
          />
        </section>
      )}

      {poste && (
        <section className="tk-sec" id="chiffres">
          <h2 className="h3">Mes derniers jours</h2>
          {histDays.length === 0 ? <p className="muted">Votre historique apparaîtra ici dès demain.</p> : (
            <div className="a-card scroll"><table className="table">
              <thead><tr><th>Jour</th><th>Tâches</th>{d.metrics.map((m) => <th key={m.id}>{m.label.split(' (')[0]}</th>)}<th>Rapport</th></tr></thead>
              <tbody>{histDays.map((h) => {
                const rows = (hist ?? []).filter((x) => x.day === h && !x.optional)
                const done = rows.filter((x) => x.status === 'fait').length
                const tp = rows.length ? Math.round((done / rows.length) * 100) : null
                const rep = repMap.get(h)
                return (
                  <tr key={h}>
                    <td className="tk-nowrap">{shortDate(h)}</td>
                    <td><span className={`tk-lv ${level(tp)}`} title={LEVEL_LABEL[level(tp)]}>{done}/{rows.length}</span></td>
                    {d.metrics.map((m) => { const v = rep?.metrics?.[m.id]; const p = rep ? metricPct(v, metricTarget(m, phase)) : null; return <td key={m.id}><span className={`tk-lv ${level(p)}`}>{rep ? fmtNum(v ?? 0) : '—'}</span></td> })}
                    <td>{rep ? <>Envoyé{rep.dg_note ? <><br /><span className="muted">« {rep.dg_note} »</span></> : null}</> : <span className="tk-tag late">Manquant</span>}</td>
                  </tr>
                )
              })}</tbody>
            </table></div>
          )}
          <p className="muted">Vert : objectif atteint · orange : 70 à 99 % · rouge : moins de 70 %.</p>
        </section>
      )}

      {pr && (
        <section className="tk-sec" id="phase">
          <h2 className="h3">Priorité de la phase : {pr.priority}</h2>
          <div className="tk-two">
            <div className="tk-stat"><span>Tâches spécifiques à ajouter à la journée</span><p style={{ margin: '6px 0 0' }}>{pr.tasks}</p></div>
            <div className="tk-stat"><span>Résultat attendu en fin de phase</span><p style={{ margin: '6px 0 0' }}>{pr.expected}</p></div>
          </div>
        </section>
      )}

      {((inds ?? []) as Ind[]).length > 0 && (
        <section className="tk-sec">
          <h2 className="h3">Mes indicateurs suivis</h2>
          <div className="a-card scroll"><table className="table"><thead><tr><th>Fréquence</th><th>Indicateur</th><th>Cible</th></tr></thead>
            <tbody>{((inds ?? []) as Ind[]).map((i, k) => <tr key={k}><td>{i.freq}</td><td>{i.label}</td><td><strong>{i.target}</strong></td></tr>)}</tbody></table></div>
        </section>
      )}

      <section className="tk-sec" id="equipe">
        <h2 className="h3">Objectifs de l’équipe — {d.phase?.label ?? 'relance 2027'}</h2>
        <div className="a-card scroll"><table className="table">
          <thead><tr><th>Résultat cumulé</th><th>Réalisé</th><th>Objectif de la phase</th><th>Avancement</th></tr></thead>
          <tbody>{((goals ?? []) as Goal[]).map((g) => {
            const target = g[phaseKey as 'v30']
            const p = target ? Math.round((g.actual / target) * 100) : null
            return (
              <tr key={g.id}><td>{g.label}</td><td><strong>{fmtNum(g.actual)}</strong></td><td>{fmtNum(target)}</td>
                <td>{p == null ? '—' : <div className={`tk-bar ${level(p)}`}><i style={{ width: `${Math.min(p, 100)}%` }} /></div>}</td></tr>
            )
          })}</tbody>
        </table></div>
      </section>

      <section className="tk-sec">
        <h2 className="h3">Rituels de l’équipe</h2>
        <div className="a-card scroll"><table className="table"><thead><tr><th>Rituel</th><th>Quand</th><th>Contenu</th></tr></thead>
          <tbody>{((rituals ?? []) as Ritual[]).map((r) => <tr key={r.id}><td><strong>{r.title}</strong><br /><span className="muted">{r.who}</span></td><td>{r.when_text}</td><td>{r.agenda}</td></tr>)}</tbody></table></div>
      </section>
    </div>
  )
}
