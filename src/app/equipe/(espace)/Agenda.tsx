'use client'
import { useMemo, useState, type ReactNode } from 'react'
import { dayNote, fraction, type WorkCal } from '@/lib/workcal'

type Day = { date: string; count: number; done: number }

const iso = (d: Date) => d.toISOString().slice(0, 10)
const at = (s: string) => new Date(`${s}T12:00:00Z`)
const add = (s: string, n: number) => iso(new Date(at(s).getTime() + n * 86400000))
const monday = (s: string) => add(s, 1 - (at(s).getUTCDay() || 7))
const NAMES = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
const long = (s: string) => new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(at(s))
const month = (s: string) => new Intl.DateTimeFormat('fr-FR', { month: 'short', timeZone: 'UTC' }).format(at(s)).replace('.', '')

/** Agenda des tâches : une semaine à la fois, un jour à la fois. Chaque tâche apparaît à sa date. */
export default function Agenda({ today, days, panels, cal }: { today: string; days: Day[]; panels: Record<string, ReactNode>; cal: WorkCal }) {
  const [sel, setSel] = useState(today)
  const info = useMemo(() => new Map(days.map((d) => [d.date, d])), [days])
  const first = monday(today), last = add(first, 7 * 9 - 1)
  const start = monday(sel)
  const week = Array.from({ length: 7 }, (_, i) => add(start, i))
  const go = (n: number) => { const t = add(start, 7 * n); setSel(t < first ? today : t > last ? last : t === first ? today : t) }
  const upcoming = days.filter((d) => d.date > today && d.count > 0).slice(0, 4)
  const total = days.filter((d) => d.date >= today).reduce((n, d) => n + d.count - d.done, 0)

  return (
    <div className="ag">
      <div className="ag-bar">
        <div className="ag-nav">
          <button type="button" onClick={() => go(-1)} disabled={start <= first} aria-label="Semaine précédente">‹</button>
          <strong>{long(week[0]).split(' ').slice(1).join(' ')} – {long(week[6]).split(' ').slice(1).join(' ')}</strong>
          <button type="button" onClick={() => go(1)} disabled={add(start, 7) > last} aria-label="Semaine suivante">›</button>
        </div>
        <button type="button" className="ag-today" onClick={() => setSel(today)} disabled={sel === today}>Aujourd’hui</button>
      </div>
      <div className="ag-week" role="tablist" aria-label="Jours de la semaine">
        {week.map((d, i) => {
          const x = info.get(d)
          const left = x ? x.count - x.done : 0
          return (
            <button key={d} type="button" role="tab" aria-selected={d === sel} className={`ag-day${d === sel ? ' on' : ''}${d === today ? ' now' : ''}${d < today ? ' past' : ''}${fraction(cal, d) === 0 ? ' we' : ''}${fraction(cal, d) === 0.5 ? ' half' : ''}`} title={dayNote(cal, d) || undefined} onClick={() => setSel(d)}>
              <span className="ag-dn">{NAMES[i]}</span>
              <b>{Number(d.slice(8))}</b>
              <small>{month(d)}</small>
              <i className={left ? 'has' : ''} aria-label={left ? `${left} tâche${left > 1 ? 's' : ''}` : 'Aucune tâche'}>{left || (x && x.count ? '✓' : '')}</i>
            </button>
          )
        })}
      </div>
      <div className="ag-head">
        <h3 style={{ textTransform: 'capitalize' }}>{sel === today ? 'Aujourd’hui · ' : ''}{long(sel)}</h3>
        {dayNote(cal, sel) && <span className="tk-tag late" role="note">{dayNote(cal, sel)}</span>}
        {sel > today && <span className="muted">Planifié · {info.get(sel)?.count ?? 0} tâche{(info.get(sel)?.count ?? 0) > 1 ? 's' : ''}</span>}
      </div>
      {panels[sel] ?? <p className="a-empty a-card">{sel < today ? 'Jour passé : les tâches non terminées figurent dans « À rattraper ».' : 'Rien de prévu ce jour-là.'}</p>}
      {sel === today && upcoming.length > 0 && (
        <div className="ag-next">
          <strong>À venir</strong>
          {upcoming.map((d) => <button key={d.date} type="button" onClick={() => { setSel(d.date) }}><span style={{ textTransform: 'capitalize' }}>{long(d.date)}</span><em>{d.count} tâche{d.count > 1 ? 's' : ''}</em></button>)}
          {total > 0 && <small className="muted">{total} tâche{total > 1 ? 's' : ''} non terminée{total > 1 ? 's' : ''} sur la période planifiée.</small>}
        </div>
      )}
    </div>
  )
}
