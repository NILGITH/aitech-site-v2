'use client'
import { useActionState, useMemo, useState } from 'react'
import { addHoliday, deleteHoliday, saveWorkWeek } from '@/app/workcal-actions'
import { type FormState } from '@/app/actions'
import { DOW_NAMES, KIND_LABEL, type WorkCal } from '@/lib/workcal'

const init: FormState = { ok: false, message: '' }
const dateFr = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

export default function CalendarForm({ cal }: { cal: WorkCal }) {
  const [wState, wAction, wPending] = useActionState(saveWorkWeek, init)
  const [hState, hAction, hPending] = useActionState(addHoliday, init)
  const [yearFilter, setYearFilter] = useState(String(new Date().getUTCFullYear()))
  const years = useMemo(() => Array.from(new Set([String(new Date().getUTCFullYear()), ...cal.holidays.map((h) => h.day.slice(0, 4))])).sort(), [cal.holidays])
  const list = cal.holidays.filter((h) => h.day.slice(0, 4) === yearFilter || (h.yearly && h.day.slice(0, 4) < yearFilter))
    .map((h) => (h.yearly && h.day.slice(0, 4) !== yearFilter ? { ...h, day: `${yearFilter}${h.day.slice(4)}`, derived: true } : { ...h, derived: false }))
    .sort((a, b) => (a.day < b.day ? -1 : 1))
  const weekHours = cal.week.reduce((n, w) => n + (w.works ? Math.max(0, (Number(w.end.slice(0, 2)) * 60 + Number(w.end.slice(3)) - Number(w.start.slice(0, 2)) * 60 - Number(w.start.slice(3)) - (w.bstart && w.bend ? Number(w.bend.slice(0, 2)) * 60 + Number(w.bend.slice(3)) - Number(w.bstart.slice(0, 2)) * 60 - Number(w.bstart.slice(3)) : 0)) / 60) : 0), 0)

  return (
    <div className="stack" style={{ gap: 28 }}>
      <form action={wAction} className="stack" style={{ gap: 14 }}>
        <h2 className="h3">Jours et horaires de travail</h2>
        <div className="a-card" style={{ overflowX: 'auto' }}>
          <table className="a-table" style={{ minWidth: 640 }}>
            <thead><tr><th>Jour</th><th>Travaillé</th><th>Arrivée</th><th>Départ</th><th>Pause (début)</th><th>Pause (fin)</th></tr></thead>
            <tbody>
              {cal.week.map((w) => (
                <tr key={w.dow}>
                  <th scope="row" style={{ textAlign: 'left' }}>{DOW_NAMES[w.dow - 1]}</th>
                  <td><input type="checkbox" name={`works_${w.dow}`} defaultChecked={w.works} aria-label={`${DOW_NAMES[w.dow - 1]} travaillé`} style={{ width: 22, height: 22 }} /></td>
                  <td><input type="time" name={`start_${w.dow}`} defaultValue={w.start} required aria-label={`${DOW_NAMES[w.dow - 1]} : arrivée`} /></td>
                  <td><input type="time" name={`end_${w.dow}`} defaultValue={w.end} required aria-label={`${DOW_NAMES[w.dow - 1]} : départ`} /></td>
                  <td><input type="time" name={`bs_${w.dow}`} defaultValue={w.bstart ?? ''} aria-label={`${DOW_NAMES[w.dow - 1]} : début de pause`} /></td>
                  <td><input type="time" name={`be_${w.dow}`} defaultValue={w.bend ?? ''} aria-label={`${DOW_NAMES[w.dow - 1]} : fin de pause`} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted" style={{ fontSize: 14 }}>Une demi-journée régulière (ex. : samedi matin) se règle ici avec un départ à midi. Semaine actuelle : environ {Math.round(weekHours * 10) / 10} h de travail.</p>
        <div className="row" style={{ gap: 12, alignItems: 'center' }}>
          <button className="btn" disabled={wPending}>{wPending ? 'Enregistrement…' : 'Enregistrer les horaires'}</button>
          {wState.message && <span role="status" style={{ color: wState.ok ? '#087443' : '#b42318' }}>{wState.message}</span>}
        </div>
      </form>

      <section className="stack" style={{ gap: 14 }}>
        <h2 className="h3">Jours fériés et demi-journées</h2>
        <form action={hAction} className="a-card stack" style={{ gap: 12, padding: 16 }}>
          <div className="two">
            <div className="field"><label htmlFor="h-day">Date</label><input id="h-day" name="day" type="date" required /></div>
            <div className="field"><label htmlFor="h-label">Nom</label><input id="h-label" name="label" required maxLength={80} placeholder="Ex. : Tabaski, veille de Noël" /></div>
          </div>
          <div className="two">
            <div className="field"><label htmlFor="h-kind">Type</label>
              <select id="h-kind" name="kind" defaultValue="ferie">{Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </div>
            <label className="row" style={{ gap: 10, alignItems: 'center', fontWeight: 600 }}><input type="checkbox" name="yearly" style={{ width: 22, height: 22 }} /> Se répète chaque année à la même date</label>
          </div>
          <div className="row" style={{ gap: 12, alignItems: 'center' }}>
            <button className="btn small" disabled={hPending}>{hPending ? 'Ajout…' : 'Ajouter'}</button>
            {hState.message && <span role="status" style={{ color: hState.ok ? '#087443' : '#b42318' }}>{hState.message}</span>}
          </div>
        </form>

        <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <strong>Année :</strong>
          {years.map((y) => <button key={y} type="button" className={`btn small${y === yearFilter ? '' : ' ghost'}`} aria-pressed={y === yearFilter} onClick={() => setYearFilter(y)}>{y}</button>)}
        </div>
        <ul className="stack" style={{ gap: 6, listStyle: 'none', padding: 0, margin: 0 }}>
          {list.length === 0 && <li className="muted">Aucun jour enregistré pour {yearFilter}.</li>}
          {list.map((h) => (
            <li key={h.id + h.day} className="a-card row" style={{ gap: 12, padding: '10px 14px', alignItems: 'center', justifyContent: 'space-between' }}>
              <span><strong style={{ textTransform: 'capitalize' }}>{dateFr(h.day)}</strong> · {h.label}<br /><small className="muted">{KIND_LABEL[h.kind]}{h.yearly ? ' · chaque année' : ''}{h.derived ? ' (fête annuelle)' : ''}</small></span>
              {!h.derived && h.id && <form action={deleteHoliday}><input type="hidden" name="id" value={h.id} /><button className="btn small ghost" aria-label={`Supprimer ${h.label}`}>Supprimer</button></form>}
            </li>
          ))}
        </ul>
        <p className="muted" style={{ fontSize: 14 }}>Les fêtes fixes et les fêtes chrétiennes mobiles de Côte d’Ivoire (2026 à 2032) sont déjà enregistrées. Les fêtes musulmanes (Aïd el-Fitr, Tabaski, Maouloud…) dépendent de l’annonce officielle chaque année : ajoutez-les ici quand la date est connue. Une demi-journée garde la journée ouvrée, avec des horaires réduits.</p>
      </section>
    </div>
  )
}
