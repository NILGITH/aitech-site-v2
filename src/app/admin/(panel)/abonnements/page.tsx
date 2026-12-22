import Link from 'next/link'
import LiveFilter from '@/components/admin/LiveFilter'
import { requirePerm } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { day } from '@/lib/adminList'
import { amountText, CATS, PER_YEAR, PERIODS } from '@/lib/subscriptions'
import PwField from '@/components/admin/PwField'
import { deleteSubscription, paySubscription, saveSubscription, setSubscriptionStatus } from '@/app/subs-actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Abonnements' }

type Sub = { id: string; name: string; category: string; provider: string | null; reference: string | null; amount: number; currency: string; period: string; next_due: string; auto_renew: boolean; payment_method: string | null; client_name: string | null; owner_id: string | null; remind_days: number[]; status: string; notes: string | null }
type Pay = { id: string; subscription_id: string; due_on: string; paid_on: string; amount: number; method: string | null; reference: string | null; note: string | null }
type Person = { user_id: string; full_name: string | null; email: string | null }
const today = () => new Date().toISOString().slice(0, 10)
const left = (d: string) => Math.round((new Date(`${d}T00:00:00Z`).getTime() - new Date(`${today()}T00:00:00Z`).getTime()) / 864e5)
const METHODS = ['Virement', 'Mobile Money', 'Carte bancaire', 'Espèces', 'Chèque', 'Prélèvement automatique']
const nf = (n: number) => new Intl.NumberFormat('fr-FR').format(Math.round(n))

function Form({ s, people, back, clients }: { s?: Sub; people: Person[]; back: string; clients: string[] }) {
  return (
    <form action={saveSubscription} className="g-form">
      <input type="hidden" name="back" value={back} />{s && <input type="hidden" name="id" value={s.id} />}
      <label>Nom du service<input name="name" required maxLength={120} defaultValue={s?.name} placeholder="Ex. Fibre Orange Business, domaine aitech.ci, Microsoft 365" /></label>
      <label>Client rattaché<input name="client_name" list="abo-clients" maxLength={160} defaultValue={s?.client_name ?? ''} placeholder="Laisser vide si c’est un abonnement d’AITECH" /></label>
      <label>Catégorie<select name="category" defaultValue={s?.category ?? 'internet'}>{Object.entries(CATS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label>Fournisseur<input name="provider" maxLength={120} defaultValue={s?.provider ?? ''} placeholder="Orange, MTN, OVH, Microsoft…" /></label>
      <label>N° client ou contrat<input name="reference" maxLength={120} defaultValue={s?.reference ?? ''} /></label>
      <label>Montant à payer<input name="amount" inputMode="decimal" required defaultValue={s?.amount ?? ''} /></label>
      <label>Devise<select name="currency" defaultValue={s?.currency ?? 'FCFA'}><option>FCFA</option><option>EUR</option><option>USD</option></select></label>
      <label>Périodicité<select name="period" defaultValue={s?.period ?? 'annuel'}>{Object.entries(PERIODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label>Prochaine échéance<input type="date" name="next_due" required defaultValue={s?.next_due ?? ''} /></label>
      <label>Moyen de paiement<input name="payment_method" maxLength={80} defaultValue={s?.payment_method ?? ''} placeholder="Carte Visa, Mobile Money…" /></label>
      <label>Responsable du paiement<select name="owner_id" defaultValue={s?.owner_id ?? ''}><option value="">Aucun (direction et administration)</option>{people.map((p) => <option key={p.user_id} value={p.user_id}>{p.full_name || p.email}</option>)}</select></label>
      <label className="wide">Notes<input name="notes" maxLength={1000} defaultValue={s?.notes ?? ''} placeholder="Ex. coupure si non payé sous 5 jours, contact support…" /></label>
      <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><input type="checkbox" name="auto_renew" defaultChecked={s?.auto_renew} style={{ width: 'auto', minHeight: 0 }} /> Renouvellement automatique</label>
      <button className="btn small" type="submit">{s ? 'Enregistrer les modifications' : 'Ajouter l’abonnement'}</button>
    </form>
  )
}

export default async function Abonnements({ searchParams }: { searchParams: Promise<{ vue?: string; client?: string; ok?: string; err?: string }> }) {
  await requirePerm('compta.abonnements.voir')
  const { vue = 'avenir', client = '', ok, err } = await searchParams
  const db = (await sessionClient())!
  const [{ data: subs }, { data: pays }, { data: people }, { data: accounts }, { data: icl }, { data: inv }] = await Promise.all([
    db.from('subscriptions').select('*').order('next_due'),
    db.from('subscription_payments').select('*').order('paid_on', { ascending: false }).limit(300),
    db.from('admins').select('user_id, full_name, email').eq('active', true).order('full_name'),
    db.from('acc_account_balances').select('id, name').eq('active', true).order('name'),
    db.from('infra_clients').select('name').order('name').limit(500),
    db.from('acc_invoices').select('client_name').order('created_at', { ascending: false }).limit(500),
  ])
  const all = ((subs ?? []) as Sub[]).map((s) => ({ ...s, amount: Number(s.amount) }))
  const payments = ((pays ?? []) as Pay[]).map((p) => ({ ...p, amount: Number(p.amount) }))
  const team = (people ?? []) as Person[]
  const clientNames = [...new Set([...all.map((s) => s.client_name), ...((icl ?? []) as { name: string }[]).map((c) => c.name), ...((inv ?? []) as { client_name: string | null }[]).map((c) => c.client_name)].filter((x): x is string => !!x && x.trim().length > 1).map((x) => x.trim()))].sort((a, b) => a.localeCompare(b, 'fr'))
  const used = [...new Set(all.map((s) => s.client_name).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, 'fr'))
  const actifs = all.filter((s) => s.status === 'actif' && (!client || (client === '_aitech' ? !s.client_name : s.client_name === client)))
  const late = actifs.filter((s) => left(s.next_due) < 0)
  const soon = actifs.filter((s) => left(s.next_due) >= 0 && left(s.next_due) <= 30)
  const monthly = actifs.filter((s) => s.currency === 'FCFA').reduce((n, s) => n + (s.amount * (PER_YEAR[s.period] ?? 1)) / 12, 0)
  const sumFcfa = (l: Sub[]) => l.filter((s) => s.currency === 'FCFA').reduce((n, s) => n + s.amount, 0)
  const foreign = actifs.some((s) => s.currency !== 'FCFA')
  const rows = vue === 'retard' ? late : vue === 'archives' ? all.filter((s) => s.status !== 'actif' && (!client || (client === '_aitech' ? !s.client_name : s.client_name === client))) : vue === 'paiements' ? [] : actifs
  const back = `${'/admin/abonnements'}?vue=${vue}${client ? `&client=${encodeURIComponent(client)}` : ''}`
  const byId = new Map(all.map((s) => [s.id, s]))
  const chip = (s: Sub) => { const d = left(s.next_due); return d < 0 ? <span className="g-late">En retard de {-d} j</span> : d === 0 ? <span className="g-late">Aujourd’hui</span> : d <= 7 ? <span className="g-late" style={{ background: '#FFF4E0', color: '#8A5300' }}>Dans {d} j</span> : d <= 30 ? <span className="a-sub">Dans {d} jours</span> : null }
  return (
    <div className="stack">
      <div className="a-head"><div><h1 className="h2">Abonnements</h1><p>Internet, messagerie, noms de domaine, serveurs, licences… Chaque échéance est suivie : des rappels partent par e-mail et WhatsApp une semaine avant l’échéance, puis toutes les 48 h (le jour même et après) jusqu’au paiement et une tâche « Payer l’abonnement » arrive chez l’administration 7 jours avant.</p></div>
        <div className="qe-bar"><Link className="btn small ghost" href="/admin/compta">Comptabilité</Link></div></div>
      {ok && <p className="g-ok" role="status">{ok}</p>}
      {err && <p className="g-err" role="alert">{err}</p>}
      <div className="g-kpis">
        <div className="g-kpi"><span>Abonnements actifs</span><b>{actifs.length}</b></div>
        <div className="g-kpi"><span>Coût mensuel moyen{foreign ? ' (hors devises)' : ''}</span><b>{nf(monthly)} FCFA</b></div>
        <div className="g-kpi warn"><span>À payer sous 30 jours</span><b>{soon.length}{sumFcfa(soon) ? ` · ${nf(sumFcfa(soon))} FCFA` : ''}</b></div>
        <div className="g-kpi warn"><span>En retard</span><b>{late.length}{sumFcfa(late) ? ` · ${nf(sumFcfa(late))} FCFA` : ''}</b></div>
      </div>
      <details className="a-card" style={{ padding: 14 }} open={all.length === 0}><summary><strong>+ Ajouter un abonnement</strong></summary><div style={{ marginTop: 10 }}><Form people={team} back={back} clients={clientNames} /></div></details>
      <datalist id="abo-clients">{clientNames.map((n) => <option key={n} value={n} />)}</datalist>
      {used.length > 0 && <form method="get" className="row" style={{ gap: 8, alignItems: 'center' }}><input type="hidden" name="vue" value={vue} /><label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>Client<select name="client" defaultValue={client}><option value="">Tous</option><option value="_aitech">Abonnements d’AITECH (sans client)</option>{used.map((n) => <option key={n} value={n}>{n}</option>)}</select></label><button className="btn small ghost" type="submit">Filtrer</button></form>}
      <nav className="tk-tabs" aria-label="Vues">
        {[['avenir', `À venir (${actifs.length})`], ['retard', `En retard (${late.length})`], ['paiements', 'Historique des paiements'], ['archives', 'Suspendus et résiliés']].map(([k, l]) => <Link key={k} href={`/admin/abonnements?vue=${k}${client ? `&client=${encodeURIComponent(client)}` : ''}`} aria-current={vue === k ? 'page' : undefined}>{l}</Link>)}
      </nav>
      {vue === 'paiements' ? (
      <LiveFilter placeholder="Rechercher un paiement…">
        <div className="a-card"><div className="scroll"><table className="a-table">
          <thead><tr><th>Payé le</th><th>Abonnement</th><th>Échéance réglée</th><th className="num">Montant</th><th>Mode</th><th>Référence</th></tr></thead>
          <tbody>{payments.map((p) => { const s = byId.get(p.subscription_id); return <tr key={p.id}><td className="nowrap">{day(p.paid_on)}</td><td><strong>{s?.name ?? '—'}</strong><span className="a-sub">{s?.provider}</span></td><td className="nowrap">{day(p.due_on)}</td><td className="num">{amountText(p.amount, s?.currency ?? 'FCFA')}</td><td>{p.method || '—'}</td><td>{p.reference || '—'}{p.note ? <span className="a-sub">{p.note}</span> : null}</td></tr> })}</tbody>
        </table>{payments.length === 0 && <p className="a-empty">Aucun paiement enregistré pour le moment.</p>}</div></div>
      </LiveFilter>
      ) : (
      <LiveFilter placeholder="Rechercher un abonnement ou un client…">
        <div className="a-card"><div className="scroll"><table className="a-table">
          <thead><tr><th>Service</th><th>Catégorie</th><th className="num">Montant</th><th>Périodicité</th><th>Prochaine échéance</th></tr></thead>
          <tbody>{rows.map((s) => {
            const mine = payments.filter((p) => p.subscription_id === s.id).slice(0, 5)
            const owner = team.find((p) => p.user_id === s.owner_id)
            return (
              <tr key={s.id}><td colSpan={5} style={{ padding: 0 }}>
                <details>
                  <summary style={{ display: 'grid', gridTemplateColumns: 'minmax(200px,1.7fr) 150px 150px 120px minmax(170px,1fr)', gap: 8, alignItems: 'center', padding: '12px 14px', cursor: 'pointer', fontSize: 13.5, minWidth: 860 }}>
                    <span><strong>{s.name}</strong>{s.status !== 'actif' && <span className="g-late" style={{ background: '#EEF0F3', color: '#626771' }}>{s.status === 'suspendu' ? 'Suspendu' : 'Résilié'}</span>}{s.client_name && <span className="a-sub" style={{ color: 'var(--navy, #1f3a8a)', fontWeight: 600 }}>Client : {s.client_name}</span>}<span className="a-sub">{s.provider || '—'}{s.reference ? ` · n° ${s.reference}` : ''}</span></span>
                    <span>{CATS[s.category]}</span>
                    <span style={{ fontWeight: 700 }}>{amountText(s.amount, s.currency)}</span>
                    <span>{PERIODS[s.period]}{s.auto_renew ? <span className="a-sub">Renouvellement auto</span> : null}</span>
                    <span>{day(s.next_due)}{s.status === 'actif' && chip(s)}</span>
                  </summary>
                  <div className="g-det">
                    {s.status === 'actif' && (
                      <form action={paySubscription} className="g-form">
                        <input type="hidden" name="id" value={s.id} /><input type="hidden" name="back" value={back} />
                        <label>Montant payé<input name="amount" inputMode="decimal" defaultValue={s.amount} /></label>
                        <label>Payé le<input type="date" name="paid_on" defaultValue={today()} /></label>
                        <label>Mode de paiement<select name="method" defaultValue={s.payment_method && METHODS.includes(s.payment_method) ? s.payment_method : METHODS[0]}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select></label>
                        <label>Référence du paiement<input name="reference" maxLength={120} placeholder="N° de transaction, facture…" /></label>
                        <label className="wide">Note<input name="note" maxLength={300} /></label>
                        {s.currency === 'FCFA' && <>
                          <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><input type="checkbox" name="expense" style={{ width: 'auto', minHeight: 0 }} defaultChecked /> L’inscrire aussi dans les dépenses</label>
                          <label>Compte débité<select name="account_id" defaultValue=""><option value="">Non précisé</option>{((accounts ?? []) as { id: string; name: string }[]).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label></>}
                        <button className="btn small" type="submit">Enregistrer le paiement</button>
                        <span className="a-sub">L’échéance avancera automatiquement d’une période ({PERIODS[s.period].toLowerCase()}).</span>
                      </form>)}
                    <details className="g-sec"><summary>Modifier cet abonnement</summary><Form s={s} people={team} back={back} clients={clientNames} /></details>
                    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                      {s.status !== 'actif' && <form action={setSubscriptionStatus}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="back" value={back} /><input type="hidden" name="status" value="actif" /><button className="btn small ghost" type="submit">Réactiver</button></form>}
                      {s.status === 'actif' && <form action={setSubscriptionStatus}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="back" value={back} /><input type="hidden" name="status" value="suspendu" /><button className="btn small ghost" type="submit">Suspendre les rappels</button></form>}
                      {s.status !== 'resilie' && <form action={setSubscriptionStatus}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="back" value={back} /><input type="hidden" name="status" value="resilie" /><button className="btn small ghost" type="submit">Marquer comme résilié</button></form>}
                    </div>
                    <p className="a-sub">Rappels : 7 jours avant puis toutes les 48 h · responsable : {owner ? owner.full_name || owner.email : 'direction et administration'}{s.payment_method ? ` · moyen : ${s.payment_method}` : ''}{s.notes ? ` · ${s.notes}` : ''}</p>
                    {mine.length > 0 && <ul className="g-hist">{mine.map((p) => <li key={p.id}>{day(p.paid_on)} · {amountText(p.amount, s.currency)} · {p.method || 'mode non précisé'}{p.reference ? ` · réf. ${p.reference}` : ''}</li>)}</ul>}
                    <details className="g-sec danger"><summary>Supprimer</summary><form action={deleteSubscription} className="g-mini"><input type="hidden" name="id" value={s.id} /><input type="hidden" name="back" value={back} /><PwField /><button className="btn small ghost" type="submit">Supprimer définitivement</button></form></details>
                  </div>
                </details>
              </td></tr>)
          })}</tbody>
        </table>{rows.length === 0 && <p className="a-empty">{vue === 'retard' ? 'Aucun abonnement en retard.' : vue === 'archives' ? 'Aucun abonnement suspendu ou résilié.' : 'Aucun abonnement pour le moment : ajoutez le premier avec le bouton ci-dessus.'}</p>}</div></div>
      </LiveFilter>
      )}
    </div>
  )
}
