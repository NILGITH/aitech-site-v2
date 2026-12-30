import Link from 'next/link'
import LiveFilter from '@/components/admin/LiveFilter'
import { requirePerm, can } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { day, money } from '@/lib/adminList'
import { POSTES } from '@/lib/tasks'
import SendLink from '@/components/admin/SendLink'
import { parseRubriques, slipNet } from '@/lib/payslip'
import PwField from '@/components/admin/PwField'
import { decideLeave, deleteEmployee, deleteLeave, deletePayslip, generatePayslips, payPayslip, saveEmployee, saveLeave, savePayslip } from '@/app/gestion-actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Ressources humaines' }

type Emp = { id: string; full_name: string; job: string | null; email: string | null; phone: string | null; hired_on: string | null; salary: number; status: string; user_id: string | null; contract_type: string | null; contract_end: string | null; department: string | null; birth_date: string | null; address: string | null; emergency_name: string | null; emergency_phone: string | null; cnps_number: string | null; notes: string | null }
type Slip = { id: string; employee_id: string; base: number; bonus: number; deductions: number; lines: ReturnType<typeof parseRubriques>; status: string; paid_on: string | null }
type Leave = { id: string; employee_id: string; kind: string; starts_on: string; ends_on: string; status: string; note: string | null }
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const LK: Record<string, string> = { conge: 'Congé', maladie: 'Maladie', permission: 'Permission', autre: 'Autre' }
const LS: Record<string, string> = { en_attente: 'En attente', accepte: 'Accepté', refuse: 'Refusé' }
const ES: Record<string, string> = { actif: 'Actif', absent: 'Absent', sorti: 'Sorti' }
const CT: Record<string, string> = { cdi: 'CDI', cdd: 'CDD', stage: 'Stage', prestataire: 'Prestataire', autre: 'Autre' }
const ini = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join('') || '?'

export default async function RH({ searchParams }: { searchParams: Promise<{ tab?: string; y?: string; m?: string; ok?: string; err?: string; edit?: string }> }) {
  const a = await requirePerm('rh')
  const sp = await searchParams
  const tab = sp.tab ?? 'employes'
  const now = new Date()
  const year = Number(sp.y) || now.getFullYear(), month = Number(sp.m) || now.getMonth() + 1
  const db = (await sessionClient())!
  const [{ data: emps }, { data: slips }, { data: leaves }, { data: accs }] = await Promise.all([
    db.from('hr_employees').select('*').order('full_name'),
    db.from('hr_payslips').select('id, employee_id, base, bonus, deductions, lines, status, paid_on').eq('year', year).eq('month', month),
    db.from('hr_leaves').select('*').order('starts_on', { ascending: false }).limit(300),
    can(a, 'compta.compta.ecrire') ? db.from('acc_accounts').select('id, name').eq('active', true).order('name') : Promise.resolve({ data: [] as { id: string; name: string }[] }),
  ])
  const { data: adm } = await db.from('admins').select('user_id, poste, postes')
  const postesByUser = new Map((adm ?? []).map((r: { user_id: string; poste: string | null; postes: string[] | null }) => [r.user_id, ((r.postes && r.postes.length ? r.postes : r.poste ? [r.poste] : []) as string[]).map((k) => POSTES[k as keyof typeof POSTES] ?? k)]))
  const employees = ((emps ?? []) as Emp[]).map((e) => ({ ...e, salary: Number(e.salary) }))
  const byId = new Map(employees.map((e) => [e.id, e]))
  const actifs = employees.filter((e) => e.status === 'actif')
  const payroll = actifs.reduce((s, e) => s + e.salary, 0)
  const todayIso = now.toISOString().slice(0, 10)
  const away = ((leaves ?? []) as Leave[]).filter((l) => l.status === 'accepte' && l.starts_on <= todayIso && l.ends_on >= todayIso).length
  const slipList = ((slips ?? []) as Slip[]).map((s) => ({ ...s, base: Number(s.base), bonus: Number(s.bonus), deductions: Number(s.deductions), lines: parseRubriques(s.lines) }))
  const edit = sp.edit ? byId.get(sp.edit) : undefined
  const backPaie = `/admin/rh?tab=paie&y=${year}&m=${month}`
  const field = (e?: Emp) => (
    <form action={saveEmployee} className="g-form" style={{ marginTop: 12 }}>
      <input type="hidden" name="id" value={e?.id ?? ''} />
      <label>Nom complet *<input name="full_name" required defaultValue={e?.full_name} /></label>
      <label>Poste<input name="job" defaultValue={e?.job ?? ''} /></label>
      <label>E-mail<input name="email" type="email" defaultValue={e?.email ?? ''} /></label>
      <label>Téléphone<input name="phone" defaultValue={e?.phone ?? ''} /></label>
      <label>Date d’embauche<input name="hired_on" type="date" defaultValue={e?.hired_on ?? ''} /></label>
      <label>Salaire mensuel (FCFA)<input name="salary" inputMode="decimal" defaultValue={e?.salary ?? 0} /></label>
      <label>Statut<select name="status" defaultValue={e?.status ?? 'actif'}>{Object.entries(ES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label>Service / département<input name="department" defaultValue={e?.department ?? ''} /></label>
      <label>Type de contrat<select name="contract_type" defaultValue={e?.contract_type ?? ''}><option value="">—</option>{Object.entries(CT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label>Fin de contrat<input name="contract_end" type="date" defaultValue={e?.contract_end ?? ''} /></label>
      <label>Date de naissance<input name="birth_date" type="date" defaultValue={e?.birth_date ?? ''} /></label>
      <label>N° CNPS<input name="cnps_number" defaultValue={e?.cnps_number ?? ''} /></label>
      <label className="wide">Adresse<input name="address" defaultValue={e?.address ?? ''} /></label>
      <label>Personne à prévenir<input name="emergency_name" defaultValue={e?.emergency_name ?? ''} /></label>
      <label>Téléphone de cette personne<input name="emergency_phone" defaultValue={e?.emergency_phone ?? ''} /></label>
      <label className="wide">Notes internes<input name="notes" defaultValue={e?.notes ?? ''} /></label>
      {e && <PwField />}
      <button className="btn small" type="submit">{e ? 'Enregistrer' : 'Ajouter l’employé'}</button>
      {e && <button className="btn small ghost" formAction={deleteEmployee} type="submit">Supprimer l’employé</button>}
    </form>
  )
  return (
    <div className="stack">
      <div className="a-head"><div><h1 className="h2">Ressources humaines</h1><p>Employés, bulletins de paie et congés. Le paiement d’un salaire crée automatiquement la dépense dans la comptabilité.</p></div></div>
      {sp.ok && <p className="g-ok" role="status">{sp.ok}</p>}
      {sp.err && <p className="g-err" role="alert">{sp.err}</p>}
      <div className="g-kpis">
        <div className="g-kpi"><span>Employés</span><b>{employees.length}</b></div>
        <div className="g-kpi good"><span>Actifs</span><b>{actifs.length}</b></div>
        <div className="g-kpi"><span>Absents aujourd’hui</span><b>{away}</b></div>
        <div className="g-kpi"><span>Masse salariale mensuelle</span><b>{money(payroll)}</b></div>
      </div>
      <nav className="tk-tabs" aria-label="Rubriques">
        {[['employes', 'Employés'], ['paie', 'Paie et bulletins'], ['conges', 'Congés et absences']].map(([k, l]) => <Link key={k} href={`/admin/rh?tab=${k}`} aria-current={tab === k ? 'page' : undefined}>{l}</Link>)}
      </nav>

      {tab === 'employes' && <>
        <details className="a-card g-box" open={!!edit}><summary>{edit ? `Fiche de ${edit.full_name}` : 'Nouvel employé (hors équipe de l’espace de travail)'}</summary>{field(edit)}
          {edit?.user_id && <div style={{ marginTop: 12, display: 'grid', gap: 6 }}><p className="a-sub" style={{ whiteSpace: 'normal' }}>Accès à l’espace de travail : envoie par e-mail un lien pour se connecter et choisir un mot de passe.</p><SendLink userId={edit.user_id} /></div>}
        </details>
        <p className="a-sub" style={{ whiteSpace: 'normal' }}>Les membres de l’équipe apparaissent ici automatiquement avec leur nom, e-mail et téléphone. Cliquez sur une fiche pour compléter les informations RH (contrat, salaire, contact d’urgence…).</p>
        <div className="ent-grid">{employees.map((e) => {
          const poste = (postesByUser.get(e.user_id ?? '') ?? []).join(', ')
          const missing = [!e.job && 'poste', !e.hired_on && 'embauche', !e.salary && 'salaire', !e.contract_type && 'contrat'].filter(Boolean) as string[]
          return <Link key={e.id} href={`/admin/rh?edit=${e.id}#top`} className="ent-tile">
            <span className="ent-logo sm" aria-hidden="true">{ini(e.full_name)}</span>
            <strong>{e.full_name}</strong>
            <small>{e.job || poste || 'Poste à renseigner'}{e.department ? ` · ${e.department}` : ''}</small>
            <small>{e.email || 'E-mail non renseigné'}</small>
            <small>{e.phone || 'Téléphone non renseigné'}</small>
            <small>{e.hired_on ? `Embauché le ${day(e.hired_on)}` : 'Date d’embauche à compléter'}{e.contract_type ? ` · ${CT[e.contract_type]}` : ''}</small>
            <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
              <span className={`badge-q ${e.status === 'actif' ? 'accepte' : e.status === 'sorti' ? 'refuse' : 'envoye'}`}>{ES[e.status]}</span>
              {e.user_id && <span className="badge-q envoye">Membre de l’équipe</span>}
              {missing.length > 0 && <span className="badge-q refuse" title="Informations à compléter">À compléter : {missing.join(', ')}</span>}
            </span>
          </Link>
        })}</div>
        {employees.length === 0 && <p className="a-empty">Aucun employé.</p>}
      </>}

      {tab === 'paie' && <>
        <form method="get" className="g-mini"><input type="hidden" name="tab" value="paie" />
          <select className="g-in" style={{ width: 160 }} name="m" defaultValue={month}>{MOIS.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}</select>
          <input className="g-in" style={{ width: 100 }} name="y" type="number" defaultValue={year} />
          <button className="btn small ghost" type="submit">Afficher</button>
        </form>
        <form action={generatePayslips} className="g-mini"><input type="hidden" name="year" value={year} /><input type="hidden" name="month" value={month} />
          <button className="btn small" type="submit">Générer les bulletins de {MOIS[month - 1]} {year}</button><span className="a-sub">Un bulletin par employé actif, au salaire de base.</span></form>
      <LiveFilter placeholder="Rechercher un bulletin ou un employé…">
        <div className="a-card"><div className="scroll"><table className="a-table">
          <thead><tr><th>Employé</th><th className="num">Base</th><th>Primes</th><th>Retenues</th><th className="num">Net à payer</th><th>Statut</th></tr></thead>
          <tbody>{slipList.map((s) => {
            const net = slipNet(s)
            const e = byId.get(s.employee_id)
            return <tr key={s.id}>
              <td><strong>{e?.full_name ?? '—'}</strong><span className="a-sub"><Link href={`/admin/bulletin/${s.id}`}>Aperçu, modifier, imprimer</Link></span></td><td className="num">{money(s.base)}</td>
              {s.status === 'brouillon'
                ? <td colSpan={2}><form action={savePayslip} className="g-mini"><input type="hidden" name="id" value={s.id} /><input type="hidden" name="back" value={backPaie} />
                    <input className="g-in" style={{ width: 110 }} name="bonus" inputMode="decimal" defaultValue={s.bonus} aria-label="Primes" /><input className="g-in" style={{ width: 110 }} name="deductions" inputMode="decimal" defaultValue={s.deductions} aria-label="Retenues" /><PwField label="Mot de passe" /><button className="btn small ghost" type="submit">Enregistrer</button><button className="btn small ghost" formAction={deletePayslip} type="submit">Supprimer</button></form></td>
                : <><td>{money(s.bonus)}</td><td>{money(s.deductions)}</td></>}
              <td className="num"><strong>{money(net)}</strong></td>
              <td>{s.status === 'paye' ? <span className="badge-q accepte">Payé {s.paid_on ? day(s.paid_on) : ''}</span> : <form action={payPayslip} className="g-mini"><input type="hidden" name="id" value={s.id} /><input type="hidden" name="back" value={backPaie} />
                {(accs ?? []).length > 0 && <select name="account_id" className="g-in" style={{ width: 150 }} defaultValue=""><option value="">Sans compte</option>{(accs ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}<button className="btn small" type="submit">Payer</button></form>}</td>
            </tr>
          })}</tbody>
        </table>{slipList.length === 0 && <p className="a-empty">Aucun bulletin pour {MOIS[month - 1]} {year}. Cliquez sur « Générer les bulletins ».</p>}</div></div>
      </LiveFilter>
        {slipList.length > 0 && <p className="a-sub" style={{ whiteSpace: 'normal' }}>Total net du mois : {money(slipList.reduce((s, x) => s + slipNet(x), 0))}. Modifiez primes et retenues avant de payer : un bulletin payé ne se modifie plus.</p>}
      </>}

      {tab === 'conges' && <>
        <details className="a-card g-box"><summary>Nouvelle demande de congé ou d’absence</summary>
          <form action={saveLeave} className="g-form" style={{ marginTop: 12 }}>
            <label>Employé *<select name="employee_id" required defaultValue="">{<option value="" disabled>Choisir…</option>}{actifs.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}</select></label>
            <label>Type<select name="kind" defaultValue="conge">{Object.entries(LK).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label>Du *<input type="date" name="starts_on" required /></label>
            <label>Au *<input type="date" name="ends_on" required /></label>
            <label className="wide">Note<input name="note" /></label>
            <button className="btn small" type="submit">Enregistrer</button>
          </form>
        </details>
      <LiveFilter placeholder="Rechercher une demande de congé…">
        <div className="a-card"><div className="scroll"><table className="a-table">
          <thead><tr><th>Employé</th><th>Type</th><th>Période</th><th>Note</th><th>Décision</th></tr></thead>
          <tbody>{((leaves ?? []) as Leave[]).map((l) => <tr key={l.id}><td><strong>{byId.get(l.employee_id)?.full_name ?? '—'}</strong></td><td>{LK[l.kind]}</td><td className="nowrap">{day(l.starts_on)} → {day(l.ends_on)}</td><td>{l.note || '—'}</td>
            <td><form action={decideLeave} className="g-mini"><input type="hidden" name="id" value={l.id} /><span className={`badge-q ${l.status === 'accepte' ? 'accepte' : l.status === 'refuse' ? 'refuse' : 'envoye'}`}>{LS[l.status]}</span>
              {l.status !== 'accepte' && <button className="btn small ghost" name="status" value="accepte" type="submit">Accepter</button>}{l.status !== 'refuse' && <button className="btn small ghost" name="status" value="refuse" type="submit">Refuser</button>}</form>
              <details className="g-sec danger" style={{ marginTop: 6 }}><summary>Supprimer</summary><form action={deleteLeave} className="g-mini"><input type="hidden" name="id" value={l.id} /><PwField /><button className="btn small ghost" type="submit">Confirmer</button></form></details></td></tr>)}</tbody>
        </table>{(leaves ?? []).length === 0 && <p className="a-empty">Aucune demande de congé.</p>}</div></div>
      </LiveFilter>
      </>}
    </div>
  )
}
