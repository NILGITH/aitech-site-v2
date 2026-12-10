import { level } from '@/lib/tasks'

export type TrendPoint = { label: string; pct: number | null; hint?: string }

/** Histogramme simple (barres colorées selon la règle vert / orange / rouge du classeur). */
export default function Trend({ points, title }: { points: TrendPoint[]; title: string }) {
  return (
    <div className="tk-trend" role="img" aria-label={`${title} : ${points.map((p) => `${p.label} ${p.pct == null ? 'sans donnée' : `${p.pct} %`}`).join(', ')}`}>
      {points.map((p, i) => (
        <div key={i} className="tk-col" title={`${p.label} : ${p.pct == null ? 'pas de tâche' : `${p.pct} %`}${p.hint ? ` — ${p.hint}` : ''}`}>
          <span className="tk-val">{p.pct == null ? '' : p.pct}</span>
          <div className="tk-barv"><i className={level(p.pct)} style={{ height: `${p.pct == null ? 0 : Math.max(Math.min(p.pct, 100), 4)}%` }} /></div>
          <span className="tk-lab">{p.label}</span>
        </div>
      ))}
    </div>
  )
}
