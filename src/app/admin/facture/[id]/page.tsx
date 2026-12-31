import { notFound } from 'next/navigation'
import { requirePerm } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { Foot } from '@/components/QuoteDoc'
import PrintButton from '@/components/PrintButton'
import AutoPrint from '@/components/AutoPrint'
import { getStamp } from '@/lib/stamp'
import { inWords, lineTotal, money, totals, type QItem } from '@/lib/quotes'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Facture', robots: { index: false } }

const MODES: Record<string, string> = { especes: 'Espèces', virement: 'Virement', cheque: 'Chèque', mobile_money: 'Mobile Money', carte: 'Carte', autre: 'Autre' }
const dateFr = (d: string) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`))

export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ embed?: string; print?: string }> }) {
  const { embed, print } = await searchParams
  await requirePerm('compta.compta.voir')
  const { id } = await params
  const db = (await sessionClient())!
  const { data: inv } = await db.from('acc_invoices').select('*').eq('id', id).maybeSingle()
  if (!inv) notFound()
  const [{ data: q }, { data: pays }] = await Promise.all([
    inv.quote_id ? db.from('quotes').select('tva_rate, items:quote_items(*)').eq('id', inv.quote_id).maybeSingle() : Promise.resolve({ data: null }),
    db.from('acc_payments').select('amount, paid_on, mode, reference').eq('invoice_id', id).order('paid_on'),
  ])
  const items = ((q?.items ?? []) as (QItem & { position: number })[]).sort((a, b) => a.position - b.position)
  const tva = Number(q?.tva_rate) || 0
  const t = items.length ? totals(items, tva) : null
  const ttc = Number(inv.amount)
  const paid = (pays ?? []).reduce((s, p) => s + Number(p.amount), 0)
  const left = Math.max(0, ttc - paid)
  const state = inv.status === 'annulee' ? { label: 'ANNULÉE', color: '#6B7686' } : left <= 0 && ttc > 0 ? { label: 'SOLDÉE', color: '#1E8E3E' } : paid > 0 ? { label: 'PAIEMENT PARTIEL', color: '#B36B00' } : { label: 'NON SOLDÉE', color: '#C0392B' }
  const stamp = await getStamp()
  return (
    <main style={{ background: '#E9ECF1', padding: '18px 8px', minHeight: '100vh' }}>
      {!embed && <div className="qd-bar no-print"><strong>Facture · {inv.number}{inv.status === 'annulee' ? ' (annulée)' : ''}</strong><PrintButton /></div>}
      {print === '1' && <AutoPrint />}
      <article className="qd">
        <section className="qd-page">
          <img className="qd-logo" src="/images/logo.png" alt="AITECH" />
          <div className="qd-head">
            <p><u><b>FACTURE N° :</b></u> {inv.number}{inv.status === 'annulee' ? ' (ANNULÉE)' : ''}</p>
            <p><u><b>Client :</b></u> {inv.client_name}</p>
            {inv.subject && <p><u><b>Objet :</b></u> {inv.subject}</p>}
            {inv.due_on && <p><u><b>Échéance :</b></u> {dateFr(inv.due_on)}</p>}
                        <p className="qd-date">Abidjan, le {dateFr(inv.issued_on)}</p>
          </div>
          <div style={{ alignSelf: 'flex-end', margin: '-4px 0 10px', padding: '6px 18px', border: `3px solid ${state.color}`, borderRadius: 8, color: state.color, font: '800 20px Arial,sans-serif', letterSpacing: 1.5, transform: 'rotate(-4deg)' }}>{state.label}</div>
          <table className="qd-table">
            <thead><tr><th style={{ width: 52 }}>QTÉ</th><th>Désignation</th><th style={{ width: 110 }}>Prix U. FCFA</th><th style={{ width: 120 }}>Total FCFA</th></tr></thead>
            <tbody>
              {items.length
                ? items.map((i, k) => <tr key={k}><td>{String(Number(i.qty)).padStart(2, '0')}</td><td>{i.designation}{i.spec ? <><br /><small>{i.spec}</small></> : null}</td><td className="qd-r">{i.offered ? 'Offert' : money(Number(i.unit_price) || 0)}</td><td className="qd-r">{i.offered ? '0' : money(lineTotal(i))}</td></tr>)
                : <tr><td>01</td><td>{inv.subject || 'Prestation'}</td><td className="qd-r">{money(ttc)}</td><td className="qd-r">{money(ttc)}</td></tr>}
              {t && tva > 0 && <>
                <tr><td colSpan={3} className="qd-r">Total HT</td><td className="qd-r">{money(t.ht)}</td></tr>
                <tr><td colSpan={3} className="qd-r">TVA {tva} %</td><td className="qd-r">{money(t.vat)}</td></tr>
              </>}
              <tr className="qd-total"><td colSpan={3}>TOTAL{t && tva > 0 ? ' TTC' : ''}</td><td className="qd-r">{money(ttc)}</td></tr>
              {paid > 0 && <>
                <tr><td colSpan={3} className="qd-r">Déjà réglé</td><td className="qd-r">{money(paid)}</td></tr>
                <tr><td colSpan={3} className="qd-r"><b>Reste à payer</b></td><td className="qd-r"><b>{money(Math.max(0, ttc - paid))}</b></td></tr>
              </>}
            </tbody>
          </table>
          {(pays ?? []).length > 0 && <div className="qd-nb"><p><b>Versements reçus :</b></p><ul>{(pays ?? []).map((p, k) => <li key={k}>{dateFr(p.paid_on)} · {money(Number(p.amount))} FCFA · {MODES[p.mode] ?? p.mode}{p.reference ? ` · réf. ${p.reference}` : ''}</li>)}</ul><p>{left <= 0 ? <b>Facture soldée.</b> : <b>Reste à payer : {money(left)} FCFA.</b>}</p></div>}
          <p className="qd-words"><i>Arrêtée la présente facture à la somme de : <b>{inWords(ttc)}</b></i></p>
          {inv.notes && <div className="qd-nb"><p><b>NB :</b></p><ul><li>{inv.notes}</li></ul></div>}
          <div className="qd-sign">
            <div><b>{inv.client_name}</b><small>Bon pour accord, date et signature</small></div>
            <div><b>AITECH CI</b>{stamp ? <img className="qd-stamp-img" src={stamp} alt="Cachet AITECH Côte d’Ivoire" /> : <span className="qd-stamp">AITECH<br />Côte d’Ivoire</span>}</div>
          </div>
          <Foot />
        </section>
      </article>
    </main>
  )
}
