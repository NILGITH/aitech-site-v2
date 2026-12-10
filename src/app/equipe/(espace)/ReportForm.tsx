'use client'
import { useActionState, useState } from 'react'
import { submitReport } from '@/app/tasks-actions'
import type { FormState } from '@/app/actions'
import { level, LEVEL_LABEL, metricPct } from '@/lib/tasks'

const init: FormState = { ok: false, message: '' }
export type MetricRow = { id: string; label: string; target: number; proof: string | null; value?: number }
type Init = { summary: string; blockers: string; tomorrow: string; opportunity: string }

/** Rapport du soir : les chiffres du jour (comparés à l'objectif de la phase) et un bilan court. */
export default function ReportForm({ day, metrics, initial, sentAt, dgNote }: { day: string; metrics: MetricRow[]; initial: Init; sentAt: string | null; dgNote: string | null }) {
  const [state, action, pending] = useActionState(submitReport, init)
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(metrics.map((m) => [m.id, m.value == null ? '' : String(m.value)])))
  return (
    <form action={action} className="tk-form">
      <input type="hidden" name="day" value={day} />
      {sentAt && <p className="notice">Rapport envoyé à {sentAt}. Vous pouvez le corriger jusqu’à la fin de la journée.</p>}
      {dgNote && <p className="tk-note"><strong>Retour de la direction :</strong> {dgNote}</p>}
      <div>
        {metrics.map((m) => {
          const raw = vals[m.id]
          const pct = raw === '' ? null : metricPct(Number(raw.replace(',', '.')), m.target)
          const lv = level(pct)
          return (
            <div className="tk-metric" key={m.id}>
              <label htmlFor={`m_${m.id}`}>{m.label}<small>Objectif du jour : {m.target}{m.proof ? ` · à vérifier dans ${m.proof}` : ''}</small></label>
              <input id={`m_${m.id}`} name={`m_${m.id}`} inputMode="decimal" value={raw} onChange={(e) => setVals({ ...vals, [m.id]: e.target.value })} placeholder="0" />
              <span className={`tk-lv ${lv}`} title={LEVEL_LABEL[lv]}>{pct == null ? '—' : `${pct} %`}</span>
            </div>
          )
        })}
        {metrics.length === 0 && <p className="muted">Aucun chiffre à saisir pour votre poste : le bilan ci-dessous suffit.</p>}
      </div>
      <div className="tk-two">
        <div className="field"><label htmlFor="summary">Bilan de la journée (réussites)</label><textarea id="summary" name="summary" rows={3} defaultValue={initial.summary} placeholder="Ce qui a bien avancé aujourd’hui" /></div>
        <div className="field"><label htmlFor="blockers">Blocages ou besoin d’aide</label><textarea id="blockers" name="blockers" rows={3} defaultValue={initial.blockers} placeholder="Ce qui vous freine (la direction est prévenue)" /></div>
        <div className="field"><label htmlFor="tomorrow">Priorités de demain</label><textarea id="tomorrow" name="tomorrow" rows={3} defaultValue={initial.tomorrow} placeholder="Les 2 ou 3 choses à faire en premier" /></div>
        <div className="field"><label htmlFor="opportunity">Opportunité commerciale repérée</label><textarea id="opportunity" name="opportunity" rows={3} defaultValue={initial.opportunity} placeholder="Client, besoin, montant estimé (au moins une par semaine)" /></div>
      </div>
      {state.message && <p role="status" className={`notice${state.ok ? '' : ' err'}`}>{state.message}</p>}
      <button className="btn" type="submit" disabled={pending} style={{ alignSelf: 'flex-start' }}>{pending ? 'Envoi…' : sentAt ? 'Mettre à jour mon rapport' : 'Envoyer mon rapport du soir'}</button>
    </form>
  )
}
