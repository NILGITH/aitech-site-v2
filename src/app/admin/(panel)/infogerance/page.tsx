import Link from 'next/link'
import LiveFilter from '@/components/admin/LiveFilter'
import { sessionClient } from '@/lib/supabase'
import { KINDS, PRIORITIES, STATUS_TONE, dt, stLabel, ticketPath, getKinds } from '@/lib/infra'
import { requireInfra, TICKET_COLS, type AdminTicket, type Tech } from '@/lib/infra-admin'
import { createStaffTicket } from '@/app/infra-admin-actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Tickets clients' }

type Row = AdminTicket & { infra_clients: { name: string } | null }
const VIEWS: [string, string][] = [['actifs', 'À traiter'], ['assigner', 'À assigner'], ['resolu', 'Résolus'], ['cloture', 'Clôturés'], ['archive', 'Archivés'], ['tous', 'Tous']]

export default async function Tickets({ searchParams }: { searchParams: Promise<{ vue?: string; tech?: string; client?: string; q?: string; ok?: string; err?: string }> }) {
  const kinds = (await getKinds()).filter((k) => k.active)
  const { admin, a } = await requireInfra()
  const { vue = 'actifs', tech, client, q, ok, err } = await searchParams
  const db = (await sessionClient())!
  const [{ data }, { data: techs }, { data: clients }] = await Promise.all([
    db.from('infra_tickets').select(`${TICKET_COLS}, infra_clients(name)`).order('created_at', { ascending: false }).limit(500),
    db.rpc('infra_techs'),
    db.from('infra_clients').select('id, name').eq('active', true).order('name'),
  ])
  const all = (data ?? []) as unknown as Row[]
  const names = new Map(((techs ?? []) as Tech[]).map((t) => [t.user_id, t.full_name]))
  const needle = (q ?? '').toLowerCase()
  const shown = all.filter((t) => {
    if (vue === 'actifs' && (t.status === 'resolu' || t.status === 'cloture')) return false
    if (vue !== 'archive' && vue !== 'tous' && t.archived_at) return false
    if (vue === 'archive' && !t.archived_at) return false
    if (vue === 'assigner' && (t.assigned_to || t.auto_assigned_at)) return false
    if (vue === 'assigner' && t.status === 'cloture') return false
    if (vue === 'resolu' && t.status !== 'resolu') return false
    if (vue === 'cloture' && t.status !== 'cloture') return false
    if (tech && t.assigned_to !== tech) return false
    if (client && (client === 'part' ? t.client_id : t.client_id !== client)) return false
    return !needle || `${t.number} ${t.subject} ${t.requester_name} ${t.infra_clients?.name ?? ''}`.toLowerCase().includes(needle)
  })
  const count = (f: (t: Row) => boolean) => all.filter(f).length
  const href = (v: string) => `/admin/infogerance?vue=${v}${tech ? `&tech=${tech}` : ''}${client ? `&client=${client}` : ''}`
  return (
    <div className="stack">
      <div className="a-head"><div><h1 className="h2">Tickets clients</h1><p>{admin ? 'Toutes les demandes d’assistance, de maintenance et de dépannage. Assignez-les à un technicien : il est prévenu par WhatsApp.' : 'Les tickets qui vous sont assignés.'}</p></div></div>
      {ok && <p className="g-ok" role="status">{ok}</p>}
      {err && <p className="g-err" role="alert">{err}</p>}
      <div className="g-kpis">
        <div className="g-kpi warn"><span>À assigner</span><b>{count((t) => !t.assigned_to && !t.auto_assigned_at && t.status !== 'cloture')}</b></div>
        <div className="g-kpi"><span>En cours</span><b>{count((t) => ['assigne', 'en_cours', 'en_attente'].includes(t.status))}</b></div>
        <div className="g-kpi warn"><span>Urgents ouverts</span><b>{count((t) => t.priority === 'urgente' && !['resolu', 'cloture'].includes(t.status))}</b></div>
        <div className="g-kpi good"><span>Résolus ou clôturés</span><b>{count((t) => ['resolu', 'cloture'].includes(t.status))}</b></div>
      </div>
      <nav className="tk-tabs" aria-label="Vues">
        {VIEWS.map(([k, l]) => <Link key={k} href={href(k)} aria-current={vue === k ? 'page' : undefined}>{l}</Link>)}
      </nav>
      <form method="get" className="g-form">
        <input type="hidden" name="vue" value={vue} />
        <label>Recherche<input name="q" defaultValue={q} placeholder="Numéro, sujet, client…" /></label>
        {admin && <label>Technicien<select name="tech" defaultValue={tech ?? ''}><option value="">Tous</option>{((techs ?? []) as Tech[]).map((t) => <option key={t.user_id} value={t.user_id}>{t.full_name}</option>)}</select></label>}
        {admin && <label>Client<select name="client" defaultValue={client ?? ''}><option value="">Tous</option><option value="part">Particuliers</option>{(clients ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
        <button className="btn small" type="submit">Filtrer</button>
      </form>
      <LiveFilter placeholder="Rechercher un ticket (numéro, sujet, client)…">
      <div className="a-card"><div className="scroll"><table className="a-table">
        <thead><tr><th>Ticket</th><th>Client</th><th>Type</th><th>Priorité</th><th>Statut</th><th>Technicien</th><th>Reçu le</th></tr></thead>
        <tbody>
          {shown.length === 0 && <tr><td colSpan={7} className="muted" style={{ padding: 20 }}>Aucun ticket dans cette vue.</td></tr>}
          {shown.map((t) => (
            <tr key={t.id}>
              <td><Link href={`/admin/infogerance/${t.id}`}><strong>{t.number}</strong></Link><span className="a-sub">{t.subject}</span></td>
              <td>{t.infra_clients?.name ?? 'Particulier'}<span className="a-sub">{t.requester_name}</span></td>
              <td>{ticketPath(t)}</td>
              <td><span className={`a-pill ${t.priority === 'urgente' ? 'warn' : t.priority === 'haute' ? 'info' : 'neutral'}`}>{PRIORITIES[t.priority]}</span></td>
              <td><span className={`a-pill ${t.archived_at ? 'off' : STATUS_TONE[t.status]}`}>{stLabel(t)}</span></td>
              <td>{t.assigned_to ? (t.assigned_to === a.user_id ? 'Moi' : names.get(t.assigned_to) ?? '—') : t.auto_assigned_at ? <span>Équipe maintenance</span> : <span className="g-late">À assigner</span>}</td>
              <td className="nowrap">{dt(t.created_at)}</td>
            </tr>
          ))}
        </tbody>
      </table></div></div>
      </LiveFilter>
      {admin && (
        <details className="a-card g-box"><summary>Saisir un ticket (demande reçue par téléphone ou sur place)</summary>
          <form action={createStaffTicket} className="g-form" style={{ marginTop: 12 }}>
            <label>Entreprise<select name="client_id" defaultValue=""><option value="">Particulier</option>{(clients ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label>Demandeur *<input name="name" required /></label>
            <label>Téléphone<input name="phone" type="tel" /></label>
            <label>E-mail<input name="email" type="email" /></label>
            <label>Type<select name="kind" defaultValue="assistance">{kinds.map((k) => <option key={k.slug} value={k.slug}>{k.label}</option>)}</select></label>
            <label>Priorité<select name="priority" defaultValue="normale">{Object.entries(PRIORITIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label className="wide">Sujet *<input name="subject" required /></label>
            <label className="wide">Description *<textarea name="description" rows={3} required /></label>
            <button className="btn small" type="submit">Créer le ticket</button>
          </form>
        </details>
      )}
    </div>
  )
}
