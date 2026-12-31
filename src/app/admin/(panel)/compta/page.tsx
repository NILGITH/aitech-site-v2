import Link from 'next/link'
import { can, getAccess, requirePerm } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { day, money } from '@/lib/adminList'
import PwField from '@/components/admin/PwField'
import ProofField from '@/components/ProofField'
import AiFillBox from '@/components/admin/AiFillBox'
import Logistique from '@/components/admin/Logistique'
import LiveFilter from '@/components/admin/LiveFilter'
import SelectAll from '@/components/admin/SelectAll'
import { COMPTA_BUCKET, parseProofs, type ProofFile } from '@/lib/compta-files'
import { addPayment, bulkExpenses, bulkInvoices, cancelInvoice, deleteAccount, deleteExpense, deleteInvoice, deletePayment, invoiceFromQuote, payExpense, saveAccount, saveExpense, saveTransfer, deleteTransfer, saveInvoice, updateAccount, updateExpense, updateInvoice } from '@/app/gestion-actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Comptabilité' }

type Inv = { client_email?: string | null; client_phone?: string | null; id: string; number: string; client_name: string; subject: string | null; issued_on: string; due_on: string | null; amount: number; status: string; paid: number; remaining: number; days_late: number; litigation: boolean }
type Pay = { id: string; invoice_id: string; amount: number; paid_on: string; mode: string; reference: string | null; account_id: string | null; files: unknown }
type Acc = { id: string; name: string; kind: string; number: string | null; balance: number; opening?: number }
type Exp = { account_id?: string | null; id: string; spent_on: string; category: string; beneficiary: string | null; description: string | null; amount: number; status: string; files: unknown }
const MODES: Record<string, string> = { especes: 'Espèces', virement: 'Virement', cheque: 'Chèque', mobile_money: 'Mobile Money', carte: 'Carte', autre: 'Autre' }
const KINDS: Record<string, string> = { caisse: 'Caisse', banque: 'Banque', mobile_money: 'Mobile Money' }
const CATS = ['salaire', 'loyer', 'transport', 'fournitures', 'internet et téléphone', 'marketing', 'impôts et taxes', 'matériel', 'autre']
const today = () => new Date().toISOString().slice(0, 10)

export default async function Compta({ searchParams }: { searchParams: Promise<{ quote?: string; bl_expense?: string; invoice?: string; expense?: string; tab?: string; compte?: string; mvt?: string; sens?: string; statut?: string; q?: string; ok?: string; err?: string }> }) {
  await requirePerm('compta.compta.voir')
  const { tab = 'factures', statut, q, ok, err, invoice, expense, quote, bl_expense, compte, mvt, sens } = await searchParams
  const uid = (v?: string) => (/^[0-9a-f-]{36}$/.test(v ?? '') ? v : undefined)
  const db = (await sessionClient())!
  const a0 = await getAccess()
  const [{ data: invs }, { data: pays }, { data: accs }, { data: exps }, { data: quotes }, { data: invoiced }] = await Promise.all([
    db.from('acc_invoice_balances').select('id, number, client_name, client_email, client_phone, subject, issued_on, due_on, amount, status, paid, remaining, days_late, litigation').order('created_at', { ascending: false }).limit(500),
    db.from('acc_payments').select('id, invoice_id, amount, paid_on, mode, reference, account_id, files').order('paid_on', { ascending: false }).limit(2000),
    db.from('acc_account_balances').select('id, name, kind, number, balance, opening').eq('active', true).order('name'),
    db.from('acc_expenses').select('id, spent_on, category, beneficiary, description, amount, status, account_id, files').order('spent_on', { ascending: false }).limit(500),
    db.from('quotes').select('id, number, kind, client_name, status').in('status', ['envoye', 'accepte']).is('converted_to', null).order('created_at', { ascending: false }).limit(100),
    db.from('acc_invoices').select('quote_id').not('quote_id', 'is', null).neq('status', 'annulee'),
  ])
  const all = ((invs ?? []) as Inv[]).map((i) => ({ ...i, amount: Number(i.amount), paid: Number(i.paid), remaining: Number(i.remaining) }))
  const live = all.filter((i) => i.status === 'emise')
  const payments = ((pays ?? []) as Pay[])
  const accounts = ((accs ?? []) as Acc[])
  const expenses = ((exps ?? []) as Exp[])
  const accName = new Map(accounts.map((a) => [a.id, a.name]))
  // Liens temporaires (1 h) vers les pièces justificatives, stockées dans un espace privé.
  const proofPaths = [...payments, ...expenses].flatMap((x) => parseProofs(x.files).map((f) => f.path))
  const signed = new Map<string, string>()
  if (proofPaths.length) { const { data: su } = await db.storage.from(COMPTA_BUCKET).createSignedUrls(proofPaths, 3600); for (const s of su ?? []) if (s.path && s.signedUrl) signed.set(s.path, s.signedUrl) }
  const proofLinks = (raw: unknown) => parseProofs(raw).map((f: ProofFile) => signed.get(f.path) ? <a key={f.path} href={signed.get(f.path)} target="_blank" rel="noopener" style={{ marginRight: 8 }}>📎 {f.name}</a> : <span key={f.path} style={{ marginRight: 8 }}>📎 {f.name}</span>)
  const sel = tab === 'comptes' && uid(compte) ? accounts.find((x) => x.id === compte) ?? null : null
  type SPay = Pay & { notes: string | null; created_at: string }
  type SExp = Exp & { created_at: string; account_id: string | null }
  let selPays: SPay[] = [], selExps: SExp[] = []
  if (sel) {
    const [{ data: sp }, { data: se }] = await Promise.all([
      db.from('acc_payments').select('id, invoice_id, amount, paid_on, mode, reference, notes, account_id, files, created_at').eq('account_id', sel.id).order('paid_on').limit(5000),
      db.from('acc_expenses').select('id, spent_on, category, beneficiary, description, amount, status, account_id, files, created_at').eq('account_id', sel.id).eq('status', 'paye').order('spent_on').limit(5000),
    ])
    selPays = (sp ?? []) as SPay[]; selExps = (se ?? []) as SExp[]
    const extra = [...selPays, ...selExps].flatMap((x) => parseProofs(x.files).map((f) => f.path)).filter((x) => !signed.has(x))
    if (extra.length) { const { data: su } = await db.storage.from(COMPTA_BUCKET).createSignedUrls(extra, 3600); for (const t of su ?? []) if (t.path && t.signedUrl) signed.set(t.path, t.signedUrl) }
  }
  type STr = { id: string; from_account_id: string; to_account_id: string; amount: number; fee: number; moved_on: string; reference: string | null; notes: string | null; files: unknown; created_at: string }
  let selTrs: STr[] = []
  if (sel) {
    const { data: tr } = await db.from('acc_transfers').select('id, from_account_id, to_account_id, amount, fee, moved_on, reference, notes, files, created_at').or(`from_account_id.eq.${sel.id},to_account_id.eq.${sel.id}`).order('moved_on').limit(5000)
    selTrs = (tr ?? []) as STr[]
    const extra2 = selTrs.flatMap((x) => parseProofs(x.files).map((f) => f.path)).filter((x) => !signed.has(x))
    if (extra2.length) { const { data: su } = await db.storage.from(COMPTA_BUCKET).createSignedUrls(extra2, 3600); for (const t of su ?? []) if (t.path && t.signedUrl) signed.set(t.path, t.signedUrl) }
  }
  const invById = new Map(all.map((i) => [i.id, i]))
  const ca = live.reduce((s, i) => s + i.amount, 0)
  const enc = live.reduce((s, i) => s + i.paid, 0)
  const reste = live.reduce((s, i) => s + i.remaining, 0)
  const spent = expenses.filter((e) => e.status === 'paye').reduce((s, e) => s + Number(e.amount), 0)
  const solde = accounts.reduce((s, a) => s + Number(a.balance), 0)
  const needle = (q ?? '').toLowerCase()
  const shown = all.filter((i) => (!needle || `${i.number} ${i.client_name}`.toLowerCase().includes(needle)) && (!statut || (statut === 'impayees' && i.status === 'emise' && i.remaining > 0) || (statut === 'retard' && i.status === 'emise' && i.days_late > 0) || (statut === 'payees' && i.status === 'emise' && i.remaining <= 0) || (statut === 'annulees' && i.status === 'annulee')))
  const used = new Set((invoiced ?? []).map((r) => r.quote_id))
  const toInvoice = (quotes ?? []).filter((x) => !used.has(x.id))
  const tabHref = (t: string) => `/admin/compta?tab=${t}`
  const back = `/admin/compta${tab !== 'factures' ? `?tab=${tab}` : ''}`
  const accountSelect = (name = 'account_id', required = true) => <select name={name} defaultValue={accounts.length === 1 ? accounts[0].id : ''} required={required}><option value="">Choisir un compte</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
  return (
    <div className="stack">
      <div className="a-head"><div><h1 className="h2">Comptabilité</h1><p>Facturation, encaissements, comptes de trésorerie et dépenses. Les impayés se suivent dans « Recouvrement ».</p></div></div>
      {ok && <p className="g-ok" role="status">{ok}</p>}
      {err && <p className="g-err" role="alert">{err}</p>}
      <div className="g-kpis">
        <div className="g-kpi"><span>Chiffre d’affaires facturé</span><b>{money(ca)}</b></div>
        <div className="g-kpi good"><span>Total encaissé</span><b>{money(enc)}</b></div>
        <div className="g-kpi warn"><span>Reste à recouvrer</span><b>{money(reste)}</b></div>
        <div className="g-kpi"><span>Dépenses payées</span><b>{money(spent)}</b></div>
        <div className="g-kpi"><span>Solde des comptes</span><b>{money(solde)}</b></div>
      </div>
      {accounts.length > 0 && <div className="g-kpis" aria-label="Solde disponible par compte">
        {accounts.map((x) => <Link key={x.id} href={`/admin/compta?tab=comptes&compte=${x.id}`} className={`g-kpi${Number(x.balance) < 0 ? ' warn' : ''}`} style={{ textDecoration: 'none', color: 'inherit' }}><span>{x.name} · {KINDS[x.kind] ?? x.kind}</span><b style={Number(x.balance) < 0 ? { color: '#b42318' } : undefined}>{money(Number(x.balance))}</b><span className="a-sub">Solde disponible</span></Link>)}
      </div>}
      <nav className="tk-tabs" aria-label="Rubriques">
        {[['factures', 'Facturation'], ['comptes', 'Comptes et trésorerie'], ['depenses', 'Dépenses'], ['logistique', 'Livraisons et achats']].map(([k, l]) => <Link key={k} href={tabHref(k)} aria-current={tab === k ? 'page' : undefined}>{l}</Link>)}
      </nav>

      {tab === 'factures' && <>
        <details className="a-card g-box"><summary>Nouvelle facture</summary>
          <form action={saveInvoice} className="g-form" style={{ marginTop: 12 }}>
            <input type="hidden" name="back" value={back} />
            {toInvoice.length > 0 && <label className="wide">Partir d’un devis ou d’une proforma (facultatif)
              <select name="quote_id" defaultValue="">
                <option value="">Facture libre (saisie manuelle)</option>
                {toInvoice.map((x) => <option key={x.id} value={x.id}>{x.kind === 'proforma' ? 'Proforma' : 'Devis'} {x.number} · {x.client_name}</option>)}
              </select>
              <span className="a-sub">Le client, l’objet et le montant TTC sont repris du document ; l’échéance par défaut est de 30 jours. Les champs que vous remplissez ci-dessous priment.</span>
            </label>}
            <AiFillBox kind="facture" />
            <label>Client *<input name="client_name" /></label>
            <label>E-mail<input name="client_email" type="email" /></label>
            <label>Téléphone<input name="client_phone" /></label>
            <label className="wide">Objet<input name="subject" /></label>
            <label>Montant TTC (FCFA) *<input name="amount" inputMode="decimal" /></label>
            <label>Date d’émission<input name="issued_on" type="date" defaultValue={today()} /></label>
            <label>Échéance<input name="due_on" type="date" /></label>
            <button className="btn small" type="submit">Créer la facture</button>
          </form>
          {toInvoice.length > 0 && <form action={invoiceFromQuote} className="g-mini" style={{ marginTop: 14 }}>
            <input type="hidden" name="back" value={back} />
            <strong>Ou facturer un devis / une proforma :</strong>
            <select name="quote_id" className="g-in" style={{ width: 'auto' }}>{toInvoice.map((x) => <option key={x.id} value={x.id}>{x.number} · {x.client_name}</option>)}</select>
            <button className="btn small ghost" type="submit">Créer la facture</button>
          </form>}
        </details>
        <LiveFilter placeholder="Rechercher une facture : numéro, client, objet, montant…" filters={[{ key: 'statut', label: 'Statut', options: [['impayees', 'Impayées'], ['retard', 'En retard'], ['payees', 'Payées'], ['annulees', 'Annulées']] }]}>
        {shown.length > 0 && can(a0, 'compta.compta.supprimer') && <form id="bulkinv" action={bulkInvoices} className="bulk-bar">
          <input type="hidden" name="back" value={back} />
          <SelectAll form="bulkinv" />
          <select name="op" defaultValue="" aria-label="Action groupée"><option value="" disabled>Action sur la sélection…</option><option value="cancel">Annuler les factures</option><option value="delete">Supprimer définitivement</option></select>
          <input type="password" name="password" placeholder="Votre mot de passe" required autoComplete="current-password" />
          <button className="btn small" type="submit">Appliquer</button>
        </form>}
        <div className="a-card inv-list">
          <div className="inv-headrow">{can(a0, 'compta.compta.supprimer') && <span className="inv-pad" />}<div className="inv-grid inv-head"><span>Facture</span><span>Client</span><span>Émission</span><span className="num">Montant TTC</span><span className="num">Payé</span><span className="num">Reste</span><span>Statut</span></div></div>
          {shown.map((i) => {
            const mine = payments.filter((p) => p.invoice_id === i.id)
            const st = i.status === 'annulee' ? 'Annulée' : i.remaining <= 0 ? 'Soldée' : i.paid > 0 ? 'Paiement partiel' : 'Non soldée'
            return (
              <div key={i.id} data-row data-f-statut={[i.status === 'emise' && i.remaining > 0 ? 'impayees' : '', i.status === 'emise' && i.days_late > 0 ? 'retard' : '', i.status === 'emise' && i.remaining <= 0 ? 'payees' : '', i.status === 'annulee' ? 'annulees' : ''].filter(Boolean).join('|')} className="inv-item">
                <div style={{ display: 'flex', alignItems: 'flex-start' }}>{can(a0, 'compta.compta.supprimer') && <input className="bulk-pick" type="checkbox" name="ids" value={i.id} form="bulkinv" aria-label={`Sélectionner ${i.number}`} style={{ margin: '16px 0 0 14px', flex: 'none' }} />}<div style={{ flex: 1, minWidth: 0 }}>
                <details>
                  <summary className="inv-grid inv-sum">
                    <span><strong>{i.number}</strong>{i.days_late > 0 && <span className="g-late">Retard {i.days_late} j</span>}</span>
                    <span>{i.client_name}<span className="a-sub">{i.subject || ''}</span></span>
                    <span>{day(i.issued_on)}{i.due_on && <span className="a-sub">Échéance {day(i.due_on)}</span>}</span>
                    <span className="num">{money(i.amount)}</span>
                    <span className="num">{money(i.paid)}</span>
                    <span className="num" style={{ fontWeight: 700 }}>{money(i.remaining)}</span>
                    <span><span className={`badge-q ${st === 'Soldée' ? 'accepte' : st === 'Annulée' ? 'refuse' : 'envoye'}`}>{st}</span></span>
                  </summary>
                  {i.status === 'annulee' && <div className="g-det"><details className="g-sec danger"><summary>Supprimer la facture annulée</summary><form action={deleteInvoice} className="g-mini"><input type="hidden" name="id" value={i.id} /><input type="hidden" name="back" value={back} /><PwField /><button className="btn small" type="submit">Supprimer définitivement</button></form></details></div>}
                  {i.status === 'emise' && <div className="g-det">
                    <p><Link href={`/admin/compta?tab=logistique&invoice=${i.id}`}>Créer un bordereau de livraison pour cette facture</Link></p>
                    {i.remaining > 0 && <form action={addPayment} className="g-form">
                      <input type="hidden" name="invoice_id" value={i.id} /><input type="hidden" name="back" value={back} />
                      <label>Montant encaissé<input name="amount" inputMode="decimal" defaultValue={i.remaining} required /></label>
                      <label>Date<input name="paid_on" type="date" defaultValue={today()} /></label>
                      <label>Mode<select name="mode" defaultValue="virement">{Object.entries(MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                      <label>Compte{accountSelect()}</label>
                      <label>Référence<input name="reference" /></label>
                      <ProofField folder="encaissements" label="Justificatif de l’encaissement (reçu, bordereau, capture)" />
                      <button className="btn small" type="submit">Enregistrer l’encaissement</button>
                    </form>}
                    {mine.length > 0 && <ul className="g-hist">{mine.map((p) => <li key={p.id}>{day(p.paid_on)} · {money(Number(p.amount))} · {MODES[p.mode]} · {p.account_id ? accName.get(p.account_id) ?? 'compte' : 'sans compte'}{p.reference ? ` · ${p.reference}` : ''} {proofLinks(p.files)}
                      <details className="g-sec danger" style={{ display: 'inline-block', marginLeft: 8 }}><summary>Supprimer</summary><form action={deletePayment} className="g-mini"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="back" value={back} /><PwField /><button className="btn small ghost" type="submit">Confirmer la suppression</button></form></details></li>)}</ul>}
                    <details className="g-sec"><summary>Modifier la facture</summary>
                      <form action={updateInvoice} className="g-form">
                        <input type="hidden" name="id" value={i.id} /><input type="hidden" name="back" value={back} />
                        <label>Client *<input name="client_name" required defaultValue={i.client_name} /></label>
                        <label>E-mail<input name="client_email" type="email" defaultValue={i.client_email ?? ''} /></label>
                        <label>Téléphone<input name="client_phone" defaultValue={i.client_phone ?? ''} /></label>
                        <label className="wide">Objet<input name="subject" defaultValue={i.subject ?? ''} /></label>
                        <label>Montant TTC *<input name="amount" inputMode="decimal" required defaultValue={i.amount} /></label>
                        <label>Émission<input name="issued_on" type="date" defaultValue={i.issued_on} /></label>
                        <label>Échéance<input name="due_on" type="date" defaultValue={i.due_on ?? ''} /></label>
                        <PwField /><button className="btn small" type="submit">Enregistrer les modifications</button>
                      </form>
                    </details>
                    <details className="g-sec danger"><summary>Supprimer ou annuler la facture</summary>
                      <p className="a-sub" style={{ whiteSpace: 'normal' }}>La suppression efface aussi ses encaissements et ses relances. L’annulation garde la trace de la facture.</p>
                      <form className="g-mini"><input type="hidden" name="id" value={i.id} /><input type="hidden" name="back" value={back} /><PwField />
                        <button className="btn small ghost" formAction={cancelInvoice} type="submit">Annuler la facture</button>
                        <button className="btn small" formAction={deleteInvoice} type="submit">Supprimer définitivement</button></form>
                    </details>
                  </div>}
                </details>
                </div>
                <span className="inv-ico">
                  <a href={`/admin/facture/${i.id}`} target="_blank" rel="noopener" title="Aperçu de la facture" aria-label={`Aperçu de la facture ${i.number}`}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg></a>
                  <a href={`/admin/facture/${i.id}?print=1`} target="_blank" rel="noopener" title="Imprimer la facture" aria-label={`Imprimer la facture ${i.number}`}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9V3h12v6" /><rect x="3" y="9" width="18" height="9" rx="2" /><path d="M6 14h12v7H6z" /></svg></a>
                </span></div>
              </div>
            )
          })}
        {shown.length === 0 && <p className="a-empty">Aucune facture. Créez-en une ci-dessus ou facturez un devis accepté.</p>}
        </div>
        </LiveFilter>
      </>}

      {tab === 'logistique' && <Logistique a={(await getAccess())!} invoiceId={uid(invoice)} expenseId={uid(expense)} quoteId={uid(quote)} blExpenseId={uid(bl_expense)} />}

      {tab === 'comptes' && <>
        <details className="a-card g-box"><summary>Nouveau compte</summary>
          <form action={saveAccount} className="g-form" style={{ marginTop: 12 }}>
            <input type="hidden" name="back" value={back} />
            <label>Nom *<input name="name" required placeholder="Compte BOA, Caisse…" /></label>
            <label>Type<select name="kind" defaultValue="banque">{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label>Numéro<input name="number" /></label>
            <label>Solde d’ouverture (FCFA)<input name="opening" inputMode="decimal" defaultValue="0" /></label>
            <button className="btn small" type="submit">Ajouter</button>
          </form>
        </details>
        {accounts.length > 1 && <details className="a-card g-box"><summary>Nouveau virement entre comptes</summary>
          <form action={saveTransfer} className="g-form" style={{ marginTop: 12 }}>
            <input type="hidden" name="back" value={back} />
            <label>Compte qui envoie *<select name="from_account_id" required defaultValue={uid(compte) ?? ''}><option value="">Choisir un compte</option>{accounts.map((x) => <option key={x.id} value={x.id}>{x.name} · {money(Number(x.balance))} FCFA</option>)}</select></label>
            <label>Compte qui reçoit *<select name="to_account_id" required defaultValue=""><option value="">Choisir un compte</option>{accounts.map((x) => <option key={x.id} value={x.id}>{x.name} · {money(Number(x.balance))} FCFA</option>)}</select></label>
            <label>Montant (FCFA) *<input name="amount" inputMode="decimal" required /></label>
            <label>Frais (FCFA, pris sur le compte qui envoie)<input name="fee" inputMode="decimal" defaultValue="0" /></label>
            <label>Date<input name="moved_on" type="date" defaultValue={today()} /></label>
            <label>Référence<input name="reference" /></label>
            <label className="wide">Motif<input name="notes" placeholder="Approvisionnement de la caisse, dépôt en banque…" /></label>
            <ProofField folder="depenses" label="Justificatif du virement (bordereau, capture)" />
            <button className="btn small" type="submit">Enregistrer le virement</button>
          </form>
          <p className="a-sub" style={{ whiteSpace: 'normal' }}>Le montant sort du premier compte et entre dans le second. Le virement est refusé si le solde ne suffit pas.</p>
        </details>}
        <LiveFilter placeholder="Rechercher un compte…">
        <div className="a-card"><div className="scroll"><table className="a-table">
          <thead><tr><th>Compte</th><th>Type</th><th>Numéro</th><th className="num">Solde</th><th>Gérer</th></tr></thead>
          <tbody>{accounts.map((a) => <tr key={a.id} className="acc-pick" style={compte === a.id ? { background: '#E8F0FB' } : undefined}><td><Link href={`/admin/compta?tab=comptes&compte=${a.id}`} title="Voir les mouvements"><strong>{a.name}</strong></Link></td><td>{KINDS[a.kind]}</td><td>{a.number || '—'}</td><td className="num"><strong style={Number(a.balance) < 0 ? { color: '#b42318' } : undefined}>{money(Number(a.balance))}</strong>{Number(a.balance) < 0 && <span className="a-sub">Solde négatif</span>}</td>
            <td><details className="g-sec"><summary>Modifier / supprimer</summary>
              <form className="g-form"><input type="hidden" name="id" value={a.id} /><input type="hidden" name="back" value={back} />
                <label>Nom<input name="name" defaultValue={a.name} required /></label>
                <label>Type<select name="kind" defaultValue={a.kind}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                <label>Numéro<input name="number" defaultValue={a.number ?? ''} /></label>
                <label>Solde d’ouverture<input name="opening" inputMode="decimal" defaultValue={Number(a.opening ?? 0)} /></label>
                <PwField />
                <button className="btn small" formAction={updateAccount} type="submit">Enregistrer</button>
                <button className="btn small ghost" formAction={deleteAccount} type="submit">Supprimer</button>
              </form></details></td></tr>)}</tbody>
        </table>{accounts.length === 0 && <p className="a-empty">Aucun compte. Ajoutez la caisse et le compte bancaire pour suivre la trésorerie.</p>}</div></div>
        </LiveFilter>
        <p className="a-sub" style={{ whiteSpace: 'normal' }}>Le solde = solde d’ouverture + encaissements + virements reçus − dépenses payées − virements envoyés (frais compris).</p>
        {sel && (() => {
          const accOpening = Number(sel.opening ?? 0)
          const raw = [
            ...selPays.map((p) => { const inv = invById.get(p.invoice_id); return { key: `p:${p.id}`, date: p.paid_on, credit: Number(p.amount), debit: 0, label: `Encaissement ${inv ? `facture ${inv.number}` : ''}`.trim(), who: inv?.client_name ?? '', created: p.created_at } }),
            ...selTrs.flatMap((t) => {
              const out = t.from_account_id === sel.id
              const other = accName.get(out ? t.to_account_id : t.from_account_id) ?? 'autre compte'
              const rows = [{ key: `t:${t.id}`, date: t.moved_on, credit: out ? 0 : Number(t.amount), debit: out ? Number(t.amount) : 0, label: out ? `Virement vers ${other}` : `Virement depuis ${other}`, who: t.notes ?? '', created: t.created_at }]
              if (out && Number(t.fee) > 0) rows.push({ key: `f:${t.id}`, date: t.moved_on, credit: 0, debit: Number(t.fee), label: `Frais de virement vers ${other}`, who: '', created: t.created_at })
              return rows
            }),
            ...selExps.map((x) => ({ key: `e:${x.id}`, date: x.spent_on, credit: 0, debit: Number(x.amount), label: `Dépense · ${x.category}`, who: x.beneficiary ?? '', created: x.created_at })),
          ].sort((m, n) => (m.date + m.created).localeCompare(n.date + n.created))
          let run = accOpening
          const withBal = raw.map((m) => { run += m.credit - m.debit; return { ...m, bal: run } }).reverse()
          const rows = withBal.filter((m) => !sens || (sens === 'entrees' ? m.credit > 0 : m.debit > 0))
          const totCr = raw.reduce((n, m) => n + m.credit, 0), totDb = raw.reduce((n, m) => n + m.debit, 0)
          const base = `/admin/compta?tab=comptes&compte=${sel.id}`
          const chosen = mvt ? withBal.find((m) => m.key === mvt) : null
          const cp = mvt?.startsWith('p:') ? selPays.find((p) => `p:${p.id}` === mvt) : null
          const ct = mvt && (mvt.startsWith('t:') || mvt.startsWith('f:')) ? selTrs.find((t) => t.id === mvt.slice(2)) : null
          const ce = mvt?.startsWith('e:') ? selExps.find((x) => `e:${x.id}` === mvt) : null
          const cinv = cp ? invById.get(cp.invoice_id) : null
          return (
            <section className="a-card" style={{ padding: 0 }} aria-label={`Mouvements de ${sel.name}`}>
              <div style={{ padding: '14px 16px', display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', justifyContent: 'space-between' }}>
                <div><h2 className="h3" style={{ margin: 0 }}>{sel.name} : mouvements</h2><span className="a-sub">Solde d’ouverture {money(accOpening)} · entrées {money(totCr)} · sorties {money(totDb)} · solde {money(Number(sel.balance))} FCFA</span></div>
                <nav className="tk-tabs" aria-label="Sens des mouvements">
                  <Link href={base} aria-current={!sens ? 'page' : undefined}>Tous</Link>
                  <Link href={`${base}&sens=entrees`} aria-current={sens === 'entrees' ? 'page' : undefined}>Entrées (crédit)</Link>
                  <Link href={`${base}&sens=sorties`} aria-current={sens === 'sorties' ? 'page' : undefined}>Sorties (débit)</Link>
                  <Link href="/admin/compta?tab=comptes">Fermer</Link>
                </nav>
              </div>
              <div className="mv-row head"><span>Date</span><span>Mouvement</span><span className="num">Entrée (crédit)</span><span className="num">Sortie (débit)</span><span className="num">Solde après</span></div>
              {rows.map((m) => (
                <Link key={m.key} href={`${base}${sens ? `&sens=${sens}` : ''}&mvt=${m.key}`} className={`mv-row${mvt === m.key ? ' sel' : ''}`} aria-current={mvt === m.key ? 'true' : undefined}>
                  <span>{day(m.date)}</span><span><strong>{m.label}</strong>{m.who && <span className="a-sub">{m.who}</span>}</span>
                  <span className="num mv-cr">{m.credit > 0 ? money(m.credit) : ''}</span><span className="num mv-db">{m.debit > 0 ? money(m.debit) : ''}</span><span className="num">{money(m.bal)}</span>
                </Link>
              ))}
              {rows.length === 0 && <p className="a-empty">Aucun mouvement sur ce compte.</p>}
              {chosen && (
                <div className="ex-det" style={{ borderTop: '2px solid var(--a-line-2)', padding: 16 }}>
                  <h3 className="h3" style={{ marginTop: 0 }}>Détail du mouvement</h3>
                  <dl className="ex-info">
                    <div><dt>Date</dt><dd>{day(chosen.date)}</dd></div>
                    <div><dt>Sens</dt><dd>{chosen.credit > 0 ? 'Entrée (crédit)' : 'Sortie (débit)'}</dd></div>
                    <div><dt>Montant</dt><dd><strong>{money(chosen.credit || chosen.debit)} FCFA</strong></dd></div>
                    <div><dt>Solde du compte après ce mouvement</dt><dd>{money(chosen.bal)} FCFA</dd></div>
                    <div><dt>Compte</dt><dd>{sel.name}{sel.number ? ` · ${sel.number}` : ''}</dd></div>
                    {cp && <>
                      <div><dt>Facture</dt><dd>{cinv ? <Link href={`/admin/compta?q=${encodeURIComponent(cinv.number)}`}>{cinv.number}</Link> : '—'}</dd></div>
                      <div><dt>Client</dt><dd>{cinv?.client_name ?? '—'}</dd></div>
                      <div><dt>Objet de la facture</dt><dd>{cinv?.subject || '—'}</dd></div>
                      <div><dt>Mode de paiement</dt><dd>{MODES[cp.mode] ?? cp.mode}</dd></div>
                      <div><dt>Référence</dt><dd>{cp.reference || '—'}</dd></div>
                      <div><dt>Note</dt><dd>{cp.notes || '—'}</dd></div>
                      <div><dt>Pièces justificatives</dt><dd>{parseProofs(cp.files).length ? proofLinks(cp.files) : '—'}</dd></div>
                    </>}
                    {ct && <>
                      <div><dt>Compte qui envoie</dt><dd>{accName.get(ct.from_account_id) ?? '—'}</dd></div>
                      <div><dt>Compte qui reçoit</dt><dd>{accName.get(ct.to_account_id) ?? '—'}</dd></div>
                      <div><dt>Montant viré</dt><dd>{money(Number(ct.amount))} FCFA</dd></div>
                      <div><dt>Frais</dt><dd>{money(Number(ct.fee))} FCFA</dd></div>
                      <div><dt>Référence</dt><dd>{ct.reference || '—'}</dd></div>
                      <div><dt>Motif</dt><dd>{ct.notes || '—'}</dd></div>
                      <div><dt>Pièces justificatives</dt><dd>{parseProofs(ct.files).length ? proofLinks(ct.files) : '—'}</dd></div>
                    </>}
                    {ce && <>
                      <div><dt>Catégorie</dt><dd>{ce.category}</dd></div>
                      <div><dt>Bénéficiaire</dt><dd>{ce.beneficiary || '—'}</dd></div>
                      <div><dt>Description</dt><dd>{ce.description || '—'}</dd></div>
                      <div><dt>Statut</dt><dd>{ce.status === 'paye' ? 'Payée' : 'À payer'}</dd></div>
                      <div><dt>Pièces justificatives</dt><dd>{parseProofs(ce.files).length ? proofLinks(ce.files) : '—'}</dd></div>
                    </>}
                  </dl>
                  {ct && can(a0, 'compta.compta.supprimer') && <details className="g-sec danger"><summary>Supprimer ce virement</summary><form action={deleteTransfer} className="g-mini"><input type="hidden" name="id" value={ct.id} /><input type="hidden" name="back" value={base} /><PwField /><button className="btn small" type="submit">Supprimer</button></form></details>}
                  <div className="ex-actions" style={{ marginTop: 10 }}>{cp && cinv && <Link className="btn small ghost" href={`/admin/compta?q=${encodeURIComponent(cinv.number)}`}>Ouvrir la facture</Link>}{ce && <Link className="btn small ghost" href="/admin/compta?tab=depenses">Ouvrir les dépenses</Link>}</div>
                </div>
              )}
            </section>
          )
        })()}
      </>}

      {tab === 'depenses' && <>
        <details className="a-card g-box"><summary>Nouvelle dépense</summary>
          <form action={saveExpense} className="g-form" style={{ marginTop: 12 }}>
            <input type="hidden" name="back" value={back} />
            <AiFillBox kind="depense" />
            <label>Date<input name="spent_on" type="date" defaultValue={today()} /></label>
            <label>Catégorie<select name="category" defaultValue="autre">{CATS.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
            <label>Bénéficiaire<input name="beneficiary" /></label>
            <label>Montant (FCFA) *<input name="amount" inputMode="decimal" required /></label>
            <label>Statut<select name="status" defaultValue="paye"><option value="paye">Payée</option><option value="a_payer">À payer</option></select></label>
            <label>Compte qui paie (si payée){accountSelect('account_id', false)}</label>
            <label className="wide">Description<input name="description" /></label>
            <ProofField folder="depenses" label="Pièces justificatives (facture, reçu, photo, PDF)" />
            <button className="btn small" type="submit">Enregistrer</button>
          </form>
        </details>
        <LiveFilter placeholder="Rechercher une dépense : bénéficiaire, description, montant…" filters={[{ key: 'statut', label: 'Statut', options: [['paye', 'Payées'], ['a_payer', 'À payer']] }, { key: 'categorie', label: 'Catégorie', options: [...new Set([...CATS, ...expenses.map((e) => e.category)])].map((c) => [c, c] as [string, string]) }]}>
        {expenses.length > 0 && a0 && <form id="bulkexp" action={bulkExpenses} className="bulk-bar">
          <input type="hidden" name="back" value={back} />
          <SelectAll form="bulkexp" />
          <select name="op" defaultValue="" aria-label="Action groupée"><option value="" disabled>Action sur la sélection…</option><option value="pay">Payer (à payer uniquement)</option><option value="delete">Supprimer</option></select>
          <select name="account_id" defaultValue="" aria-label="Compte qui paie"><option value="">Compte pour le paiement…</option>{accounts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          <input type="password" name="password" placeholder="Mot de passe (suppression)" autoComplete="current-password" />
          <button className="btn small" type="submit">Appliquer</button>
        </form>}
        <div className="a-card ex-list">
          <div className="ex-head"><span>Date</span><span>Catégorie et bénéficiaire</span><span>Compte de décaissement</span><span style={{ textAlign: 'right' }}>Montant</span><span>Statut</span></div>
          {expenses.map((e) => (
            <div key={e.id} data-row data-f-statut={e.status} data-f-categorie={e.category} style={{ display: 'flex', alignItems: 'flex-start' }}>
            {a0 && <input className="bulk-pick" type="checkbox" name="ids" value={e.id} form="bulkexp" aria-label="Sélectionner cette dépense" style={{ margin: '16px 0 0 12px', flex: 'none' }} />}
            <details className="ex-item" style={{ flex: 1, minWidth: 0 }}>
              <summary className="ex-row">
                <span className="nowrap">{day(e.spent_on)}</span>
                <span><strong>{e.category}</strong><span className="a-sub">{e.beneficiary || 'Sans bénéficiaire'}</span></span>
                <span>{e.account_id ? <Link href={`/admin/compta?tab=comptes&compte=${e.account_id}`}>{accName.get(e.account_id) ?? '—'}</Link> : e.status === 'paye' ? <span className="g-late">Sans compte</span> : <span className="a-sub">Pas encore payée</span>}</span>
                <span className="num" style={{ textAlign: 'right', fontWeight: 700 }}>{money(Number(e.amount))} FCFA</span>
                <span>{e.status === 'paye' ? <span className="badge-q accepte">Payée</span> : <span className="badge-q envoye">À payer</span>}</span>
              </summary>
              <div className="ex-det">
                <dl className="ex-info">
                  <div><dt>Description</dt><dd>{e.description || '—'}</dd></div>
                  <div><dt>Compte</dt><dd>{e.account_id ? accName.get(e.account_id) ?? '—' : e.status === 'paye' ? <span className="g-late">À rattacher à un compte</span> : 'Pas encore payée'}</dd></div>
                  <div><dt>Pièces justificatives</dt><dd>{parseProofs(e.files).length ? proofLinks(e.files) : '—'}</dd></div>
                </dl>
                <div className="ex-actions">
                  {e.category === 'matériel' && <Link className="btn small ghost" href={`/admin/compta?tab=logistique&expense=${e.id}`}>Bon de commande</Link>}
                  <Link className="btn small ghost" href={`/admin/compta?tab=logistique&bl_expense=${e.id}`}>Bordereau de livraison</Link>
                </div>
                {e.status !== 'paye' && <details className="g-sec"><summary>Payer cette dépense</summary><form action={payExpense} className="g-form"><input type="hidden" name="id" value={e.id} /><input type="hidden" name="back" value={back} /><label>Compte qui paie{accountSelect()}</label><ProofField folder="depenses" label="Justificatif du paiement" /><button className="btn small" type="submit">Payer et retirer du compte</button></form></details>}
                <details className="g-sec"><summary>Modifier ou supprimer</summary>
                  <form className="g-form"><input type="hidden" name="id" value={e.id} /><input type="hidden" name="back" value={back} />
                    <label>Date<input name="spent_on" type="date" defaultValue={e.spent_on} /></label>
                    <label>Catégorie<select name="category" defaultValue={e.category}>{[...new Set([...CATS, e.category])].map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
                    <label>Bénéficiaire<input name="beneficiary" defaultValue={e.beneficiary ?? ''} /></label>
                    <label>Montant<input name="amount" inputMode="decimal" required defaultValue={Number(e.amount)} /></label>
                    <label>Compte<select name="account_id" defaultValue={e.account_id ?? ''} required={e.status === 'paye'}><option value="">{e.status === 'paye' ? 'Choisir un compte' : 'Pas encore payée'}</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
                    <label className="wide">Description<input name="description" defaultValue={e.description ?? ''} /></label>
                    <ProofField folder="depenses" label="Pièces justificatives" initial={parseProofs(e.files)} />
                    <PwField />
                    <button className="btn small" formAction={updateExpense} type="submit">Enregistrer</button>
                    <button className="btn small ghost" formAction={deleteExpense} type="submit">Supprimer</button>
                  </form>
                </details>
              </div>
            </details>
            </div>

          ))}
          {expenses.length === 0 && <p className="a-empty">Aucune dépense enregistrée.</p>}
        </div>
        </LiveFilter>
      </>}
    </div>
  )
}
