'use client'
import { useState } from 'react'
import { Foot } from '@/components/QuoteDoc'
import { money } from '@/lib/quotes'
import { slipGains, slipNet, slipRetenues, type Rubrique } from '@/lib/payslip'

export type SlipDoc = {
  id: string; employee: string; job: string | null; department: string | null; cnps: string | null; hired_on: string | null; contract: string | null
  periode: string; status: string; paid_on: string | null
  base: number; bonus: number; deductions: number; lines: Rubrique[]; notes: string
}
const nb = (v: string) => { const n = Number(v.replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : 0 }
const dateFr = (d: string) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`))

export default function PayslipEditor({ d, editable, action }: { d: SlipDoc; editable: boolean; action: (f: FormData) => void | Promise<void> }) {
  const [base, setBase] = useState(String(d.base))
  const [bonus, setBonus] = useState(String(d.bonus))
  const [ded, setDed] = useState(String(d.deductions))
  const [lines, setLines] = useState<{ label: string; kind: 'gain' | 'retenue'; amount: string }[]>(d.lines.map((l) => ({ ...l, amount: String(l.amount) })))
  const [notes, setNotes] = useState(d.notes)
  const cur = { base: nb(base), bonus: nb(bonus), deductions: nb(ded), lines: lines.filter((l) => l.label.trim()).map((l) => ({ ...l, amount: nb(l.amount) })) }
  const gains = slipGains(cur), ret = slipRetenues(cur), net = slipNet(cur)
  const upd = (i: number, p: Partial<(typeof lines)[number]>) => setLines((x) => x.map((l, k) => (k === i ? { ...l, ...p } : l)))
  const rows: { label: string; gain: number; ret: number }[] = [
    { label: 'Salaire de base', gain: cur.base, ret: 0 },
    ...(cur.bonus ? [{ label: 'Primes', gain: cur.bonus, ret: 0 }] : []),
    ...cur.lines.map((l) => ({ label: l.label, gain: l.kind === 'gain' ? l.amount : 0, ret: l.kind === 'retenue' ? l.amount : 0 })),
    ...(cur.deductions ? [{ label: 'Retenues', gain: 0, ret: cur.deductions }] : []),
  ]
  return (
    <div className="ps-wrap">
      {editable && <form action={action} className="a-card ps-form no-print">
        <input type="hidden" name="id" value={d.id} />
        <h2 className="h3" style={{ margin: 0 }}>Modifier le bulletin</h2>
        <p className="a-sub" style={{ whiteSpace: 'normal' }}>L’aperçu à droite se met à jour en direct. Enregistrez avant de payer : un bulletin payé ne se modifie plus.</p>
        <label>Salaire de base (FCFA)<input name="base" inputMode="decimal" value={base} onChange={(e) => setBase(e.target.value)} /></label>
        <label>Primes (FCFA)<input name="bonus" inputMode="decimal" value={bonus} onChange={(e) => setBonus(e.target.value)} /></label>
        <label>Retenues (FCFA)<input name="deductions" inputMode="decimal" value={ded} onChange={(e) => setDed(e.target.value)} /></label>
        <fieldset className="ps-lines"><legend>Rubriques supplémentaires</legend>
          {lines.map((l, i) => <div key={i} className="ps-line">
            <input name="line_label" placeholder="Ex. Indemnité de transport" value={l.label} onChange={(e) => upd(i, { label: e.target.value })} aria-label="Libellé de la rubrique" />
            <select name="line_kind" value={l.kind} onChange={(e) => upd(i, { kind: e.target.value as 'gain' | 'retenue' })} aria-label="Type"><option value="gain">Gain</option><option value="retenue">Retenue</option></select>
            <input name="line_amount" inputMode="decimal" placeholder="Montant" value={l.amount} onChange={(e) => upd(i, { amount: e.target.value })} aria-label="Montant" />
            <button type="button" className="btn small ghost" onClick={() => setLines((x) => x.filter((_, k) => k !== i))} aria-label="Retirer la rubrique">Retirer</button>
          </div>)}
          <button type="button" className="btn small ghost" onClick={() => setLines((x) => [...x, { label: '', kind: 'gain', amount: '' }])}>Ajouter une rubrique</button>
        </fieldset>
        <label>Note sur le bulletin<textarea name="notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        <label className="g-pw">Votre mot de passe pour confirmer<input type="password" name="password" required autoComplete="current-password" /></label>
        <button className="btn small" type="submit">Enregistrer le bulletin</button>
      </form>}
      <article className="qd ps-doc">
        <section className="qd-page" style={{ minHeight: 0 }}>
          <img className="qd-logo" src="/images/logo.png" alt="AITECH" />
          <h1 className="ps-title">BULLETIN DE SALAIRE</h1>
          <p className="ps-period">Période : {d.periode}</p>
          <table className="ps-meta"><tbody>
            <tr><th>Employeur</th><td>AITECH Côte d’Ivoire</td><th>Employé</th><td>{d.employee}</td></tr>
            <tr><th>Fonction</th><td>{d.job || '—'}</td><th>Service</th><td>{d.department || '—'}</td></tr>
            <tr><th>N° CNPS</th><td>{d.cnps || '—'}</td><th>Contrat</th><td>{d.contract || '—'}</td></tr>
            <tr><th>Date d’embauche</th><td>{d.hired_on ? dateFr(d.hired_on) : '—'}</td><th>Statut</th><td>{d.status === 'paye' ? `Payé${d.paid_on ? ` le ${dateFr(d.paid_on)}` : ''}` : 'Brouillon'}</td></tr>
          </tbody></table>
          <table className="qd-table navy">
            <thead><tr><th>Rubrique</th><th style={{ width: '22%', textAlign: 'right' }}>Gains (FCFA)</th><th style={{ width: '22%', textAlign: 'right' }}>Retenues (FCFA)</th></tr></thead>
            <tbody>
              {rows.map((r, i) => <tr key={i}><td>{r.label}</td><td style={{ textAlign: 'right' }}>{r.gain ? money(r.gain) : ''}</td><td style={{ textAlign: 'right' }}>{r.ret ? money(r.ret) : ''}</td></tr>)}
              <tr><td><b>Totaux</b></td><td style={{ textAlign: 'right' }}><b>{money(gains)}</b></td><td style={{ textAlign: 'right' }}><b>{money(ret)}</b></td></tr>
            </tbody>
          </table>
          <p className="ps-net">Net à payer : <b>{money(net)} FCFA</b></p>
          {notes.trim() && <p className="ps-notes">{notes}</p>}
          <div className="qd-sign">
            <div><b>L’employé</b><small>Nom, date et signature</small></div>
            <div><b>AITECH CI</b><span className="qd-stamp">AITECH<br />Côte d’Ivoire</span><small>La Direction</small></div>
          </div>
          <Foot />
        </section>
      </article>
    </div>
  )
}
