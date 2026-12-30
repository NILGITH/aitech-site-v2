import { notFound } from 'next/navigation'
import Link from 'next/link'
import { can, requirePerm } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import PrintButton from '@/components/PrintButton'
import PayslipEditor, { type SlipDoc } from '@/components/PayslipEditor'
import { parseRubriques } from '@/lib/payslip'
import { savePayslipFull } from '@/app/gestion-actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Bulletin de salaire', robots: { index: false } }
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const CT: Record<string, string> = { cdi: 'CDI', cdd: 'CDD', stage: 'Stage', prestataire: 'Prestataire', autre: 'Autre' }

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const a = await requirePerm('rh')
  const { id } = await params
  const { ok, err } = await searchParams
  const db = (await sessionClient())!
  const { data: p } = await db.from('hr_payslips').select('*, emp:hr_employees(full_name, job, department, cnps_number, hired_on, contract_type)').eq('id', id).maybeSingle()
  if (!p) notFound()
  const e = (p.emp ?? {}) as { full_name?: string; job?: string | null; department?: string | null; cnps_number?: string | null; hired_on?: string | null; contract_type?: string | null }
  const d: SlipDoc = {
    id: p.id, employee: e.full_name ?? '—', job: e.job ?? null, department: e.department ?? null, cnps: e.cnps_number ?? null, hired_on: e.hired_on ?? null,
    contract: e.contract_type ? CT[e.contract_type] ?? e.contract_type : null, periode: `${MOIS[p.month - 1]} ${p.year}`, status: p.status, paid_on: p.paid_on,
    base: Number(p.base), bonus: Number(p.bonus), deductions: Number(p.deductions), lines: parseRubriques(p.lines), notes: p.notes ?? '',
  }
  const editable = p.status === 'brouillon' && can(a, 'rh.paie.generer')
  return (
    <main style={{ background: '#E9ECF1', padding: '18px 8px', minHeight: '100vh' }}>
      <div className="qd-bar"><strong>Bulletin · {d.employee} · {d.periode}</strong><span style={{ display: 'flex', gap: 10 }}><Link className="btn small ghost" href={`/admin/rh?tab=paie&y=${p.year}&m=${p.month}`}>Retour à la paie</Link><PrintButton /></span></div>
      {ok && <p className="g-ok no-print" role="status" style={{ maxWidth: 1100, margin: '0 auto 10px' }}>{ok}</p>}
      {err && <p className="g-err no-print" role="alert" style={{ maxWidth: 1100, margin: '0 auto 10px' }}>{err}</p>}
      <PayslipEditor d={d} editable={editable} action={savePayslipFull} />
    </main>
  )
}
