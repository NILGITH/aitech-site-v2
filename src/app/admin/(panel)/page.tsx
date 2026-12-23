import Link from 'next/link'
import { redirect } from 'next/navigation'
import { can, getAccess, onlyTeamSpace } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { poll } from '@/lib/data'
import { formatXof } from '@/lib/format'

const TZ = 'Africa/Abidjan'
type Act = { at: string; kind: string; text: string; href: string; status: string }
const ST: Record<string, string> = { new: 'Nouvelle', pending: 'À traiter', partial: 'Acompte', in_progress: 'En cours', confirmed: 'Confirmée', paid: 'Payée', attended: 'Présent', done: 'Clôturée', archived: 'Clôturée', cancelled: 'Annulée', failed: 'Échouée' }

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ refus?: string }> }) {
  const { refus } = await searchParams
  const me = await getAccess()
  if (me && onlyTeamSpace(me)) redirect('/equipe')
  if (!can(me, 'tableau')) {
    return (
      <div className="stack" style={{ gap: 16 }}>
        <h1 className="h2">Bienvenue{me?.full_name ? `, ${me.full_name}` : ''}</h1>
        {refus && <p className="warn" role="alert">Votre profil ne donne pas accès à cette partie du backoffice. Demandez à un administrateur de modifier vos autorisations si besoin.</p>}
        <p className="muted">Le tableau de bord principal est réservé à l’administrateur et aux personnes à qui l’accès a été donné. Utilisez le menu à gauche pour ouvrir vos modules.</p>
      </div>
    )
  }
  const money = can(me, 'compta.compta.voir')
  const db = (await sessionClient())!
  const monthStart = new Date(); monthStart.setUTCDate(1); monthStart.setUTCHours(0, 0, 0, 0)
  const [quotes, orders, enrolls, regs, events, txs, votes, pay, accInv, accPay] = await Promise.all([
    db.from('quote_requests').select('name, company, status, created_at').order('created_at', { ascending: false }).limit(2000),
    db.from('orders').select('reference, customer_name, total_xof, amount_paid, status, created_at, paid_at').order('created_at', { ascending: false }).limit(500),
    db.from('training_enrollments').select('reference, full_name, training_title, amount_xof, amount_paid, status, created_at, paid_at').order('created_at', { ascending: false }).limit(500),
    db.from('event_registrations').select('reference, full_name, event_id, event_title, seats, amount_xof, amount_paid, status, created_at, paid_at').order('created_at', { ascending: false }).limit(1000),
    db.from('events').select('id, slug, title, starts_at, capacity, published').gte('starts_at', new Date().toISOString()).order('starts_at').limit(4),
    db.from('payment_transactions').select('amount_xof, mode, created_at').order('created_at', { ascending: false }).limit(1000),
    db.from('poll_votes').select('challenge'),
    db.from('payment_settings').select('enabled, mode').eq('id', 1).maybeSingle(),
    money ? db.from('acc_invoices').select('id, number, client_name, amount, status, due_on').eq('status', 'emise').limit(3000) : Promise.resolve({ data: [] }),
    money ? db.from('acc_payments').select('invoice_id, amount, paid_on').limit(10000) : Promise.resolve({ data: [] }),
  ])
  const O = orders.data ?? [], E = enrolls.data ?? [], R = regs.data ?? [], Q = quotes.data ?? [], T = txs.data ?? []

  // Chiffre d’affaires encaissé : paiements en ligne et paiements saisis à la main.
  // Encaissé : versements en ligne (journal Kkiapay) + dossiers soldés à la main.
  type Rec = { total: number; paidAmt: number; s: string; at: string | null }
  const recs: Rec[] = [...O.map((o) => ({ total: o.total_xof, paidAmt: o.amount_paid ?? 0, s: o.status, at: o.paid_at })), ...E.map((e) => ({ total: e.amount_xof, paidAmt: e.amount_paid ?? 0, s: e.status, at: e.paid_at })), ...R.map((r) => ({ total: r.amount_xof, paidAmt: r.amount_paid ?? 0, s: r.status, at: r.paid_at }))]
  const manual = recs.filter((x) => x.s === 'paid' && x.paidAmt === 0)
  const live = T.filter((t) => t.mode === 'live')
  const cashTotal = live.reduce((n, t) => n + t.amount_xof, 0) + manual.reduce((n, x) => n + x.total, 0)
  const cashMonth = live.filter((t) => new Date(t.created_at) >= monthStart).reduce((n, t) => n + t.amount_xof, 0) + manual.filter((x) => x.at && new Date(x.at) >= monthStart).reduce((n, x) => n + x.total, 0)
  const due = recs.filter((x) => ['pending', 'confirmed', 'partial'].includes(x.s)).reduce((n, x) => n + x.total - x.paidAmt, 0)
  const partials = recs.filter((x) => x.s === 'partial').length
  const online = live

  const closedQ = Q.filter((q) => q.status === 'done' || q.status === 'archived').length
  const todo = [
    { n: Q.filter((q) => q.status === 'new').length, label: 'demandes de devis nouvelles', href: '/admin/devis' },
    { n: O.filter((o) => o.status === 'pending' || o.status === 'partial').length, label: 'commandes à solder', href: '/admin/commandes' },
    { n: E.filter((e) => e.status === 'pending').length, label: 'inscriptions formation à confirmer', href: '/admin/inscriptions' },
    { n: R.filter((r) => r.status === 'pending').length, label: 'participants événement à confirmer', href: '/admin/participants' },
  ]

  const seats = (id: string) => R.filter((r) => r.event_id === id && r.status !== 'cancelled').reduce((n, r) => n + r.seats, 0)

  const acts: Act[] = [
    ...Q.slice(0, 8).map((q) => ({ at: q.created_at, kind: 'Devis', text: `${q.name}${q.company ? `, ${q.company}` : ''}`, href: '/admin/devis', status: q.status })),
    ...O.slice(0, 8).map((o) => ({ at: o.created_at, kind: 'Commande', text: `${o.reference} · ${o.customer_name} · ${formatXof(o.total_xof)}`, href: '/admin/commandes', status: o.status })),
    ...E.slice(0, 8).map((e) => ({ at: e.created_at, kind: 'Formation', text: `${e.full_name} · ${e.training_title}`, href: '/admin/inscriptions', status: e.status })),
    ...R.slice(0, 8).map((r) => ({ at: r.created_at, kind: 'Événement', text: `${r.full_name} · ${r.event_title} (${r.seats} pl.)`, href: '/admin/participants', status: r.status })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10)

  const counts = poll.map((o) => ({ label: o.label, n: (votes.data ?? []).filter((v) => v.challenge === o.id).length }))
  const totalVotes = counts.reduce((s, c) => s + c.n, 0)
  const p = pay.data
  // Comptabilité : encaissements enregistrés et factures émises pas encore soldées.
  const todayIso = new Date().toISOString().slice(0, 10), monthIso = todayIso.slice(0, 7)
  const AP = (accPay.data ?? []) as { invoice_id: string; amount: number | string; paid_on: string }[]
  const AI = (accInv.data ?? []) as { id: string; number: string; client_name: string; amount: number | string; due_on: string | null }[]
  const paidBy = new Map<string, number>()
  for (const x of AP) paidBy.set(x.invoice_id, (paidBy.get(x.invoice_id) ?? 0) + Number(x.amount))
  const accMonth = AP.filter((x) => x.paid_on.startsWith(monthIso)).reduce((n, x) => n + Number(x.amount), 0)
  const accTotal = AP.reduce((n, x) => n + Number(x.amount), 0)
  const pending = AI.map((i) => ({ ...i, left: Number(i.amount) - (paidBy.get(i.id) ?? 0) })).filter((i) => i.left > 0.5).sort((a, b) => (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999'))
  const pendingSum = pending.reduce((n, i) => n + i.left, 0)
  const late = pending.filter((i) => i.due_on && i.due_on < todayIso)
  const lateSum = late.reduce((n, i) => n + i.left, 0)

  return (
    <div className="stack dash" style={{ gap: 36 }}>
      {refus && <p className="warn" role="alert">Votre profil ne donne pas accès à cette partie du backoffice. Demandez à un administrateur de modifier vos autorisations si besoin.</p>}
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <h1 className="h2">Tableau de bord</h1>
        <Link href="/admin/parametres/paiements" className={`paystate ${p?.enabled ? (p.mode === 'live' ? 'live' : 'test') : 'off'}`}>
          Paiement en ligne : {p?.enabled ? (p.mode === 'live' ? 'actif (production)' : 'actif (sandbox, test)') : 'désactivé'}
        </Link>
      </div>

      <section className="kpis" aria-label="Chiffres clés">
        <div className="kpi main"><span>Encaissé ce mois</span><b>{formatXof(cashMonth)}</b><small>{formatXof(cashTotal)} depuis le début</small></div>
        <div className="kpi"><span>Reste à encaisser</span><b>{formatXof(due)}</b><small>{partials ? `dont ${partials} dossier${partials > 1 ? 's' : ''} en plusieurs fois` : 'commandes et inscriptions en attente'}</small></div>
        <div className="kpi"><span>Paiements en ligne</span><b>{online.length}</b><small>{formatXof(online.reduce((n, t) => n + t.amount_xof, 0))} via Kkiapay (production)</small></div>
        <div className="kpi"><span>Devis ouverts</span><b>{Q.length - closedQ}</b><small>ouvertes · {closedQ} clôturée{closedQ > 1 ? 's' : ''} (traitées ou archivées)</small></div>
      </section>

      {money && (
        <section className="stack" style={{ gap: 14 }} aria-label="Comptabilité">
          <div className="row" style={{ justifyContent: 'space-between' }}><h2 className="h3">Encaissements et factures</h2><Link className="link" href="/admin/compta">Ouvrir la comptabilité</Link></div>
          <div className="kpis">
            <div className="kpi main"><span>Encaissements du mois</span><b>{formatXof(accMonth)}</b><small>{formatXof(accTotal)} encaissés au total</small></div>
            <div className="kpi"><span>Factures en attente d’encaissement</span><b>{formatXof(pendingSum)}</b><small>{pending.length} facture{pending.length > 1 ? 's' : ''} à encaisser</small></div>
            <div className="kpi"><span>Dont en retard</span><b>{formatXof(lateSum)}</b><small>{late.length} facture{late.length > 1 ? 's' : ''} échue{late.length > 1 ? 's' : ''}</small></div>
          </div>
          {pending.length > 0 && (
            <ul className="evlist">{pending.slice(0, 8).map((i) => (
              <li key={i.id}><div><strong>{i.number} · {i.client_name}</strong><span className="muted">{i.due_on ? `échéance ${new Date(`${i.due_on}T12:00:00Z`).toLocaleDateString('fr-FR')}` : 'sans échéance'}{i.due_on && i.due_on < todayIso ? ' · en retard' : ''}</span></div><div className="fill"><span>{formatXof(i.left)} restant{Number(i.amount) !== i.left ? ` sur ${formatXof(Number(i.amount))}` : ''}</span></div></li>
            ))}</ul>
          )}
        </section>
      )}

      <section className="stack" style={{ gap: 14 }}>
        <h2 className="h3">À traiter</h2>
        <div className="todo">
          {todo.map((t) => (
            <Link key={t.href} href={t.href} className={t.n ? 'hot' : undefined}><b>{t.n}</b><span>{t.label}</span></Link>
          ))}
        </div>
      </section>

      <div className="dash-grid">
        <section className="panel-a">
          <div className="row" style={{ justifyContent: 'space-between' }}><h2 className="h3">Prochains événements</h2><Link className="link" href="/admin/contenus/events">Gérer</Link></div>
          {(events.data ?? []).length === 0 ? <p className="muted">Aucun événement à venir. <Link href="/admin/contenus/events">Programmer un événement</Link></p> : (
            <ul className="evlist">
              {(events.data ?? []).map((e) => {
                const n = seats(e.id), pct = e.capacity ? Math.min(100, Math.round((n / e.capacity) * 100)) : null
                return (
                  <li key={e.id}>
                    <div><strong>{e.title}</strong><span className="muted">{new Date(e.starts_at).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: TZ })}{!e.published ? ' · non publié' : ''}</span></div>
                    <div className="fill" aria-label={`${n} places réservées${e.capacity ? ` sur ${e.capacity}` : ''}`}>
                      <span>{n}{e.capacity ? ` / ${e.capacity}` : ''} places</span>
                      {pct != null && <i><em style={{ width: `${pct}%` }} /></i>}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <section className="panel-a">
          <h2 className="h3">Activité récente</h2>
          {acts.length === 0 ? <p className="muted">Aucune activité pour le moment.</p> : (
            <ul className="acts">
              {acts.map((a, i) => (
                <li key={i}><Link href={a.href}><span className="tag">{a.kind}</span><span className="t">{a.text}</span><span className={`badge-s ${a.status}`}>{ST[a.status] ?? a.status}</span><time className="muted">{new Date(a.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: TZ })}</time></Link></li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="panel-a">
        <h2 className="h3">Sondage de l&apos;accueil : principal défi informatique ({totalVotes} vote{totalVotes > 1 ? 's' : ''})</h2>
        <ul className="bars">
          {counts.map((c) => {
            const pct = totalVotes ? Math.round((c.n / totalVotes) * 100) : 0
            return <li key={c.label}><span>{c.label}</span><i><em style={{ width: `${pct}%` }} /></i><b>{pct} %</b></li>
          })}
        </ul>
      </section>
    </div>
  )
}
