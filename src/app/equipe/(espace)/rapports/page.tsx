import { can, getAccess } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { loadMembers } from '@/lib/teamdata'
import { emailReport } from '@/app/tasks-actions'
import { addDays, fmtNum, isoDow, longDate, postesLabel, shortDate, today, type Metric, type Poste, type Report } from '@/lib/tasks'
import PrintButton from './PrintButton'
import { getWorkCal } from '@/lib/workcal-server'
import { workdaysBetween } from '@/lib/workcal'

export const metadata = { title: 'Rapports' }
type Inst = { user_id: string; day: string; status: string; optional: boolean; title: string; freq: string | null }
type Rep = Report & { opportunity: string | null }

function range(kind: string, ref: string) {
  if (kind === 'mois') { const f = `${ref.slice(0, 7)}-01`; const d = new Date(`${f}T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return { from: f, to: d.toISOString().slice(0, 10), label: new Date(`${f}T12:00:00Z`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }) } }
  const dow = isoDow(ref); const from = addDays(ref, 1 - dow); return { from, to: addDays(from, 6), label: `semaine du ${shortDate(from)} au ${shortDate(addDays(from, 6))}` }
}

export default async function Reports({ searchParams }: { searchParams: Promise<{ type?: string; ref?: string; pers?: string }> }) {
  const a = (await getAccess())!
  const db = (await sessionClient())!
  const sp = await searchParams
  const cal = await getWorkCal()
  const boss = can(a, 'taches_equipe')
  const kind = sp.type === 'mois' ? 'mois' : 'semaine'
  const ref = /^\d{4}-\d{2}-\d{2}$/.test(sp.ref ?? '') ? sp.ref! : today()
  const r = range(kind, ref)
  const { members } = await loadMembers(db)
  const pers = boss ? (members.some((m) => m.user_id === sp.pers) ? sp.pers! : '') : a.user_id
  const people = pers ? members.filter((m) => m.user_id === pers) : members
  const ids = people.map((m) => m.user_id)
  const [{ data: ins }, { data: reps }, { data: mets }, { data: posts }] = await Promise.all([
    db.from('task_instances').select('user_id, day, status, optional, title, freq').gte('day', r.from).lte('day', r.to).in('user_id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']),
    db.from('task_reports').select('*').gte('day', r.from).lte('day', r.to).in('user_id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']).order('day'),
    db.from('task_metrics').select('*').order('position'),
    db.from('social_posts').select('status, day').gte('day', r.from).lte('day', r.to),
  ])
  const I = (ins ?? []) as Inst[], R = (reps ?? []) as Rep[], M = (mets ?? []) as Metric[]
  const workdays = workdaysBetween(cal, r.from, r.to < today() ? r.to : today())
  const rows = people.map((m) => {
    const t = I.filter((x) => x.user_id === m.user_id && !x.optional)
    const done = t.filter((x) => x.status === 'fait').length
    const rp = R.filter((x) => x.user_id === m.user_id)
    const mm = M.filter((x) => m.postes.includes(x.poste as Poste))
    const sums = mm.map((x) => ({ x, sum: rp.reduce((n, y) => n + (Number((y.metrics ?? {})[x.id]) || 0), 0), target: 0 }))
    return { m, total: t.length, done, blocked: t.filter((x) => x.status === 'bloque').length, reps: rp, sums }
  })
  const pub = (posts ?? []) as { status: string }[]
  const url = (o: Record<string, string>) => { const u = new URLSearchParams({ type: kind, ref, ...(pers && boss ? { pers } : {}), ...o }); return `/equipe/rapports?${u}` }
  const shift = (n: number) => kind === 'mois' ? (() => { const d = new Date(`${ref.slice(0, 7)}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10) })() : addDays(ref, 7 * n)
  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="a-head"><div><h1 className="h2" style={{ textTransform: 'capitalize' }}>Rapport {kind === 'mois' ? 'mensuel' : 'hebdomadaire'} : {r.label}</h1>
        <p>{pers ? `${people[0]?.full_name || people[0]?.email} · ${postesLabel(people[0]?.postes)}` : 'Toute l’équipe'} · compilé automatiquement à partir des tâches et des rapports du soir ({workdays} jours ouvrés écoulés).</p></div>
        <div className="row no-print" style={{ gap: 8 }}><PrintButton />
          <form action={emailReport}><input type="hidden" name="type" value={kind} /><input type="hidden" name="ref" value={ref} /><input type="hidden" name="pers" value={pers} /><button className="btn small" type="submit">Me l’envoyer par e-mail</button></form></div></div>

      <nav className="tk-tabs no-print" aria-label="Période">
        <a href={url({ type: 'semaine' })} aria-current={kind === 'semaine' ? 'page' : undefined}>Hebdomadaire</a>
        <a href={url({ type: 'mois' })} aria-current={kind === 'mois' ? 'page' : undefined}>Mensuel</a>
        <a href={url({ ref: shift(-1) })}>← Précédent</a>
        {r.to < today() && <a href={url({ ref: shift(1) })}>Suivant →</a>}
        {boss && <><a href={url({ pers: '' })} aria-current={!pers ? 'page' : undefined}>Toute l’équipe</a>{members.map((m) => <a key={m.user_id} href={url({ pers: m.user_id })} aria-current={pers === m.user_id ? 'page' : undefined}>{(m.full_name || m.email || '').split(' ')[0]}</a>)}</>}
      </nav>

      <section className="tk-sec"><h2 className="h3">1. Synthèse</h2>
        <div className="a-card scroll"><table className="table"><thead><tr><th>Personne</th><th>Tâches faites</th><th>Réalisation</th><th>Bloquées</th><th>Rapports du soir</th></tr></thead><tbody>
          {rows.map((x) => { const p = x.total ? Math.round((x.done / x.total) * 100) : null; return <tr key={x.m.user_id}><td><strong>{x.m.full_name || x.m.email}</strong><br /><span className="muted">{postesLabel(x.m.postes)}</span></td><td>{x.done} / {x.total}</td><td>{p == null ? '—' : `${p} %`}</td><td>{x.blocked}</td><td>{x.reps.length} / {workdays}</td></tr> })}
          {rows.length === 0 && <tr><td className="a-empty" colSpan={5}>Aucune donnée sur cette période.</td></tr>}
        </tbody></table></div>
        {pub.length > 0 && <p className="muted">Réseaux sociaux : {pub.filter((p) => p.status === 'publie').length} publications en ligne sur {pub.filter((p) => p.status !== 'annule').length} prévues.</p>}
      </section>

      <section className="tk-sec"><h2 className="h3">2. Chiffres de la période</h2>
        {rows.every((x) => x.sums.length === 0) ? <p className="muted">Aucun chiffre saisi.</p> : rows.map((x) => x.sums.length > 0 && (
          <div key={x.m.user_id} className="a-card scroll"><table className="table"><thead><tr><th>{x.m.full_name || x.m.email}</th><th>Cumul de la période</th></tr></thead><tbody>
            {x.sums.map((s) => <tr key={s.x.id}><td>{s.x.label}</td><td><strong>{fmtNum(s.sum)}</strong></td></tr>)}</tbody></table></div>))}
      </section>

      <section className="tk-sec"><h2 className="h3">3. Faits marquants, blocages et opportunités</h2>
        {rows.map((x) => (
          <div key={x.m.user_id} className="a-card" style={{ padding: 14 }}>
            <strong>{x.m.full_name || x.m.email}</strong>
            {x.reps.length === 0 ? <p className="muted">Aucun rapport du soir sur la période.</p> : x.reps.map((y) => (
              <div key={y.day} style={{ marginTop: 8 }}><span className="muted" style={{ textTransform: 'capitalize' }}>{longDate(y.day)}</span>
                {y.summary && <p style={{ margin: '2px 0' }}><strong>Bilan :</strong> {y.summary}</p>}
                {y.blockers && <p style={{ margin: '2px 0' }}><strong>Blocage :</strong> {y.blockers}</p>}
                {y.opportunity && <p style={{ margin: '2px 0' }}><strong>Opportunité :</strong> {y.opportunity}</p>}
                {y.tomorrow && <p style={{ margin: '2px 0' }}><strong>Suite :</strong> {y.tomorrow}</p>}</div>))}
          </div>))}
      </section>
    </div>
  )
}
