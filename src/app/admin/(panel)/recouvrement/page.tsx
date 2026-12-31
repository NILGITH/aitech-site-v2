import Link from 'next/link'
import LiveFilter from '@/components/admin/LiveFilter'
import { requirePerm } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { day, money } from '@/lib/adminList'
import PwField from '@/components/admin/PwField'
import ProofField from '@/components/ProofField'
import { createLetter } from '@/app/letters-actions'
import { addDunning, addPayment, deleteDunning, toggleLitigation } from '@/app/gestion-actions'

export const maxDuration = 60
export const dynamic = 'force-dynamic'
export const metadata = { title: 'Recouvrement' }

type Inv = { id: string; number: string; client_name: string; client_email: string | null; client_phone: string | null; due_on: string | null; amount: number; paid: number; remaining: number; days_late: number; litigation: boolean; status: string }
type Dun = { id: string; invoice_id: string; kind: string; note: string | null; promised_on: string | null; sent: boolean; done_at: string }
const KIND: Record<string, string> = { email: 'E-mail', whatsapp: 'WhatsApp', appel: 'Appel', visite: 'Visite', mise_en_demeure: 'Mise en demeure' }
const today = () => new Date().toISOString().slice(0, 10)

export default async function Recouvrement({ searchParams }: { searchParams: Promise<{ vue?: string; ok?: string; err?: string }> }) {
  await requirePerm('recouvrement.impayes.voir')
  const { vue = 'impayees', ok, err } = await searchParams
  const db = (await sessionClient())!
  const [{ data: invs }, { data: duns }, { data: accs }] = await Promise.all([
    db.from('acc_invoice_balances').select('id, number, client_name, client_email, client_phone, due_on, amount, paid, remaining, days_late, litigation, status').eq('status', 'emise').order('due_on', { ascending: true, nullsFirst: false }).limit(500),
    db.from('acc_dunning').select('id, invoice_id, kind, note, promised_on, sent, done_at').order('done_at', { ascending: false }).limit(2000),
    db.from('acc_accounts').select('id, name').eq('active', true).order('name'),
  ])
  const accounts = (accs ?? []) as { id: string; name: string }[]
  const all = ((invs ?? []) as Inv[]).map((i) => ({ ...i, amount: Number(i.amount), paid: Number(i.paid), remaining: Number(i.remaining) }))
  const dunnings = (duns ?? []) as Dun[]
  const open = all.filter((i) => i.remaining > 0)
  const reste = open.reduce((s, i) => s + i.remaining, 0)
  const retard = open.filter((i) => i.days_late > 0)
  const recouvre = all.reduce((s, i) => s + i.paid, 0)
  const litiges = open.filter((i) => i.litigation)
  const rate = recouvre + reste > 0 ? Math.round((recouvre / (recouvre + reste)) * 100) : 0
  const rows = vue === 'retard' ? retard : vue === 'contentieux' ? litiges : vue === 'payees' ? all.filter((i) => i.remaining <= 0) : open
  const back = `/admin/recouvrement?vue=${vue}`
  return (
    <div className="stack">
      <div className="a-head"><div><h1 className="h2">Recouvrement</h1><p>Suivi des impayés et des relances clients. Chaque relance est notée ; un e-mail ou un WhatsApp peut partir directement.</p></div>
        <div className="qe-bar"><Link className="btn small ghost" href="/admin/compta">Aller à la comptabilité</Link></div></div>
      {ok && <p className="g-ok" role="status">{ok}</p>}
      {err && <p className="g-err" role="alert">{err}</p>}
      <div className="g-kpis">
        <div className="g-kpi warn"><span>Reste à recouvrer</span><b>{money(reste)}</b></div>
        <div className="g-kpi good"><span>Déjà recouvré</span><b>{money(recouvre)}</b></div>
        <div className="g-kpi"><span>Taux de recouvrement</span><b>{rate} %</b></div>
        <div className="g-kpi warn"><span>Factures en retard</span><b>{retard.length}</b></div>
        <div className="g-kpi"><span>Dossiers contentieux</span><b>{litiges.length}</b></div>
      </div>
      <nav className="tk-tabs" aria-label="Vues">
        {[['impayees', `Impayées (${open.length})`], ['retard', `En retard (${retard.length})`], ['contentieux', `Contentieux (${litiges.length})`], ['payees', 'Soldées']].map(([k, l]) => <Link key={k} href={`/admin/recouvrement?vue=${k}`} aria-current={vue === k ? 'page' : undefined}>{l}</Link>)}
      </nav>
      <LiveFilter placeholder="Rechercher une facture ou un client…">
      <div className="a-card"><div className="scroll"><table className="a-table">
        <thead><tr><th>Facture / client</th><th>Échéance</th><th className="num">Montant dû</th><th className="num">Recouvré</th><th className="num">Reste</th><th>Dernière relance</th></tr></thead>
        <tbody>{rows.map((i) => {
          const mine = dunnings.filter((d) => d.invoice_id === i.id)
          const last = mine[0]
          return (
            <tr key={i.id}><td colSpan={6} style={{ padding: 0 }}>
              <details>
                <summary style={{ display: 'grid', gridTemplateColumns: 'minmax(180px,1.6fr) 130px 120px 120px 120px minmax(150px,1fr)', gap: 8, alignItems: 'center', padding: '12px 14px', cursor: 'pointer', fontSize: 13.5, minWidth: 900 }}>
                  <span><strong>{i.number}</strong>{i.litigation && <span className="g-late">Contentieux</span>}<span className="a-sub">{i.client_name}</span></span>
                  <span>{i.due_on ? day(i.due_on) : '—'}{i.days_late > 0 && <span className="g-late">Retard {i.days_late} j</span>}</span>
                  <span style={{ textAlign: 'right' }}>{money(i.amount)}</span>
                  <span style={{ textAlign: 'right' }}>{money(i.paid)}</span>
                  <span style={{ textAlign: 'right', fontWeight: 700 }}>{money(i.remaining)}</span>
                  <span>{last ? `${KIND[last.kind]} · ${day(last.done_at)}` : 'Aucune'}<span className="a-sub">{last?.promised_on ? `Promesse : ${day(last.promised_on)}` : ''}</span></span>
                </summary>
                <div className="g-det">
                  {i.remaining > 0 && <>
                    <form action={addDunning} className="g-form">
                      <input type="hidden" name="invoice_id" value={i.id} /><input type="hidden" name="back" value={back} />
                      <label>Type de relance<select name="kind" defaultValue="email">{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                      <label>Promesse de paiement<input type="date" name="promised_on" /></label>
                      <label className="wide">Message ou note<input name="note" placeholder="Ajouté au message envoyé, ou noté dans le journal" /></label>
                      <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><input type="checkbox" name="send" value="1" style={{ width: 'auto', minHeight: 0 }} /> Envoyer vraiment (e-mail ou WhatsApp)</label>
                      <button className="btn small" type="submit">Enregistrer la relance</button>
                    </form>
                    <form action={addPayment} className="g-form">
                      <input type="hidden" name="invoice_id" value={i.id} /><input type="hidden" name="back" value={back} />
                      <label>Montant recouvré<input name="amount" inputMode="decimal" defaultValue={i.remaining} /></label>
                      <label>Date<input type="date" name="paid_on" defaultValue={today()} /></label>
                      <label>Mode<select name="mode" defaultValue="virement"><option value="virement">Virement</option><option value="especes">Espèces</option><option value="cheque">Chèque</option><option value="mobile_money">Mobile Money</option><option value="carte">Carte</option></select></label>
                      <label>Compte encaissé<select name="account_id" required defaultValue={accounts.length === 1 ? accounts[0].id : ''}><option value="">Choisir un compte</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
                      <ProofField folder="encaissements" label="Justificatif (facultatif)" />
                      <button className="btn small ghost" type="submit">Enregistrer un encaissement</button>
                    </form>
                    <form action={createLetter} className="g-mini">
                      <input type="hidden" name="kind" value="relance" /><input type="hidden" name="ref_type" value="invoice" /><input type="hidden" name="ref_id" value={i.id} />
                      <input type="hidden" name="client_name" value={i.client_name} /><input type="hidden" name="email" value={i.client_email ?? ''} />
                      <input type="hidden" name="subject" value={`Relance de paiement : facture ${i.number}`} />
                      <input type="hidden" name="context" value={`Relance de paiement. Facture ${i.number} de ${money(i.remaining)} FCFA restant dû${i.due_on ? `, échéance du ${day(i.due_on)}` : ''}${i.days_late > 0 ? `, en retard de ${i.days_late} jours` : ''}. ${i.days_late > 0 ? (i.litigation ? 'Dossier contentieux : ton ferme.' : 'Ton courtois.') : 'Pas encore en retard : rappel courtois avant l’échéance, sans parler de retard.'}`} />
                      <button className="btn small ghost" type="submit">Rédiger un courrier de relance ou de rappel (IA)</button>
                    </form>
                    <form action={toggleLitigation} className="g-mini"><input type="hidden" name="id" value={i.id} /><input type="hidden" name="back" value={back} /><input type="hidden" name="value" value={i.litigation ? '0' : '1'} /><button className="btn small ghost" type="submit">{i.litigation ? 'Sortir du contentieux' : 'Passer en contentieux'}</button>
                      <span className="a-sub">{[i.client_email, i.client_phone].filter(Boolean).join(' · ') || 'Aucune coordonnée : complétez la facture pour pouvoir envoyer.'}</span></form>
                  </>}
                  {mine.length > 0 && <ul className="g-hist">{mine.map((d) => <li key={d.id}>{day(d.done_at)} · {KIND[d.kind]}{d.sent ? ' (envoyé)' : ''}{d.note ? ` · ${d.note}` : ''}{d.promised_on ? ` · promesse ${day(d.promised_on)}` : ''}
                    <details className="g-sec danger" style={{ display: 'inline-block', marginLeft: 8 }}><summary>Supprimer</summary><form action={deleteDunning} className="g-mini"><input type="hidden" name="id" value={d.id} /><input type="hidden" name="back" value={back} /><PwField /><button className="btn small ghost" type="submit">Confirmer</button></form></details></li>)}</ul>}
                </div>
              </details>
            </td></tr>
          )
        })}</tbody>
      </table>{rows.length === 0 && <p className="a-empty">Rien à afficher ici. Les factures émises dans la comptabilité apparaissent dès qu’il reste un montant à payer.</p>}</div></div>
      </LiveFilter>
    </div>
  )
}
