import { requirePerm } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { saveActual } from '@/app/tasks-actions'
import { fmtNum, level, phaseOf, today, type Phase } from '@/lib/tasks'

type Goal = { id: string; label: string; v0: number; v30: number; v90: number; v200: number; v2027: number; comment: string | null; actual: number; updated_at: string }
type Kpi = { id: string; domaine: string; label: string; definition: string | null; freq: string | null; owner: string | null; unit: string; t1: number | null; t2: number | null; t3: number | null; t4: number | null; y2028: number | null; y2029: number | null; actual: number | null; actuals: Record<string, number> | null }

export default async function Goals({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const { t } = await searchParams
  await requirePerm('taches_equipe.objectifs')
  const db = (await sessionClient())!
  const [{ data: goals }, { data: kpis }, { data: phases }] = await Promise.all([
    db.from('task_goals').select('*').order('position'), db.from('task_kpis').select('*').order('position'), db.from('task_phases').select('*').order('phase'),
  ])
  const phase = phaseOf(today(), (phases ?? []) as Phase[])?.phase ?? 1
  const key = phase <= 1 ? 'v30' : phase === 2 ? 'v90' : 'v200'
  const nowQ = Math.min(4, Math.max(1, Math.ceil((new Date().getUTCMonth() + 1) / 3)))
  const yr = new Date().getUTCFullYear()
  const defQ = yr === 2027 ? nowQ : 1
  const q = /^[1-4]$/.test(t ?? '') ? Number(t) : defQ
  const qKey = `t${q}` as 't1' | 't2' | 't3' | 't4'
  const QL = `T${q}`
  const pct = (k: Kpi, v: number | null | undefined, target: number | null) => { if (v == null || !target) return null; const lowerBetter = /délai|coût|rotation/i.test(k.label); return Math.round(lowerBetter ? (target / (v || 1)) * 100 : (v / target) * 100) }
  const kp = (kpis ?? []) as Kpi[]
  const perQ = [1, 2, 3, 4].map((n) => { const ps = kp.map((k) => pct(k, k.actuals?.[`T${n}`], k[`t${n}` as 't1'])).filter((x): x is number => x != null); return { n, count: ps.length, avg: ps.length ? Math.round(ps.reduce((a, b) => a + b, 0) / ps.length) : null } })
  const domains = Array.from(new Set(((kpis ?? []) as Kpi[]).map((k) => k.domaine)))
  return (
    <div className="stack" style={{ gap: 24 }}>
      <div className="a-head"><div><h1 className="h2">Objectifs et KPI</h1><p>Saisissez chaque vendredi les résultats cumulés de l’équipe, et chaque mois les KPI du plan stratégique. Les barres se colorent comme dans le classeur : vert à 100 %, orange de 70 à 99 %, rouge en dessous.</p></div></div>

      <section className="tk-sec">
        <h2 className="h3">Résultats cumulés de la relance</h2>
        <div className="a-card scroll"><table className="table">
          <thead><tr><th>Indicateur</th><th>Départ</th><th>J30</th><th>J90</th><th>J200</th><th>Fin 2027</th><th>Réalisé</th><th>Avancement (phase en cours)</th></tr></thead>
          <tbody>{((goals ?? []) as Goal[]).map((g) => {
            const target = g[key as 'v30']; const p = target ? Math.round((g.actual / target) * 100) : null
            return (
              <tr key={g.id}><td><strong>{g.label}</strong>{g.comment && <><br /><span className="muted" style={{ fontSize: 12 }}>{g.comment}</span></>}</td>
                <td>{fmtNum(g.v0)}</td><td>{fmtNum(g.v30)}</td><td>{fmtNum(g.v90)}</td><td>{fmtNum(g.v200)}</td><td>{fmtNum(g.v2027)}</td>
                <td><form action={saveActual} className="tk-inline"><input type="hidden" name="table" value="task_goals" /><input type="hidden" name="id" value={g.id} /><input name="actual" defaultValue={g.actual} inputMode="decimal" aria-label={`Réalisé : ${g.label}`} /><button className="btn small" type="submit">OK</button></form></td>
                <td>{p == null ? <span className="muted">—</span> : <div className={`tk-bar ${level(p)}`} title={`${p} %`}><i style={{ width: `${Math.min(p, 100)}%` }} /></div>}</td></tr>
            )
          })}</tbody>
        </table></div>
      </section>

      <section className="tk-sec">
        <h2 className="h3">KPI du plan stratégique 2027-2031, par trimestre</h2>
        <nav className="tk-tabs" aria-label="Trimestre">
          {perQ.map((x) => <a key={x.n} href={`/admin/taches/objectifs?t=${x.n}`} aria-current={x.n === q ? 'page' : undefined}>T{x.n} 2027{x.avg != null ? ` · ${x.avg} %` : ''}</a>)}
        </nav>
        <p className="muted">Cibles du trimestre {QL} 2027. Saisissez le réalisé à la revue mensuelle du 5 et à la clôture du trimestre ; chaque trimestre garde son propre réalisé, et l’atteinte moyenne s’affiche dans l’onglet.</p>
        {domains.map((dom) => (
          <div key={dom} className="a-card scroll"><table className="table">
            <thead><tr><th>{dom}</th><th>Fréquence</th><th>Responsable</th><th>Cible {QL} 2027</th><th>Réalisé {QL}</th><th>Atteinte</th><th>Cible 2028</th></tr></thead>
            <tbody>{kp.filter((k) => k.domaine === dom).map((k) => {
              const target = k[qKey]; const v = k.actuals?.[QL]; const p = pct(k, v, target)
              return (
                <tr key={k.id}><td><strong>{k.label}</strong><br /><span className="muted" style={{ fontSize: 12 }}>{k.definition}</span></td><td>{k.freq}</td><td>{k.owner}</td>
                  <td>{fmtNum(target, k.unit)}</td>
                  <td><form action={saveActual} className="tk-inline"><input type="hidden" name="table" value="task_kpis" /><input type="hidden" name="quarter" value={QL} /><input type="hidden" name="id" value={k.id} /><input name="actual" defaultValue={v ?? ''} inputMode="decimal" aria-label={`Réalisé ${QL} : ${k.label}`} /><button className="linkbtn" type="submit">OK</button></form></td>
                  <td>{p == null ? <span className="muted">—</span> : <span className={`tk-lv ${level(p)}`}>{p} %</span>}</td>
                  <td>{fmtNum(k.y2028, k.unit)}</td></tr>
              )
            })}</tbody>
          </table></div>
        ))}
      </section>
    </div>
  )
}
