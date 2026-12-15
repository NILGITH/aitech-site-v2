import Link from 'next/link'
import { sessionClient } from '@/lib/supabase'
import { KINDS, PRIORITIES, d10, duration, stLabel, getKinds } from '@/lib/infra'
import { requireInfra, TICKET_COLS, type AdminTicket, type Tech } from '@/lib/infra-admin'
import PrintButton from '@/components/PrintButton'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Rapports d’infogérance' }

type Row = AdminTicket & { infra_clients: { name: string } | null }
const iso = (d: Date) => d.toISOString().slice(0, 10)
const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null)

function tally<T>(rows: T[], key: (r: T) => string) {
  const m = new Map<string, number>()
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + 1)
  return [...m.entries()].sort((a, b) => b[1] - a[1])
}

export default async function Rapports({ searchParams }: { searchParams: Promise<{ du?: string; au?: string; client?: string; tech?: string }> }) {
  await getKinds()
  const { admin } = await requireInfra()
  const now = new Date()
  const sp = await searchParams
  const du = /^\d{4}-\d{2}-\d{2}$/.test(sp.du ?? '') ? sp.du! : iso(new Date(now.getFullYear(), now.getMonth(), 1))
  const au = /^\d{4}-\d{2}-\d{2}$/.test(sp.au ?? '') ? sp.au! : iso(now)
  const db = (await sessionClient())!
  let query = db.from('infra_tickets').select(`${TICKET_COLS}, infra_clients(name)`).gte('created_at', `${du}T00:00:00+00:00`).lte('created_at', `${au}T23:59:59+00:00`).order('created_at').limit(5000)
  if (sp.client) query = sp.client === 'part' ? query.is('client_id', null) : query.eq('client_id', sp.client)
  if (sp.tech) query = query.eq('assigned_to', sp.tech)
  const [{ data }, { data: techs }, { data: clients }] = await Promise.all([query, db.rpc('infra_techs'), db.from('infra_clients').select('id, name').order('name')])
  const rows = (data ?? []) as unknown as Row[]
  const tn = new Map(((techs ?? []) as Tech[]).map((t) => [t.user_id, t.full_name]))
  const ms = (a: string | null, b: string) => (a ? new Date(a).getTime() - new Date(b).getTime() : null)
  const first = rows.map((r) => ms(r.first_response_at, r.created_at)).filter((x): x is number => x != null)
  const solve = rows.map((r) => ms(r.resolved_at, r.created_at)).filter((x): x is number => x != null)
  const resolved = rows.filter((r) => r.status === 'resolu' || r.status === 'cloture').length
  const today = iso(now)
  const yd = new Date(now); yd.setDate(yd.getDate() - 1)
  const pm = new Date(now.getFullYear(), now.getMonth() - 1, 1), pme = new Date(now.getFullYear(), now.getMonth(), 0)
  const q = (extra: Record<string, string>) => new URLSearchParams({ du, au, ...(sp.client ? { client: sp.client } : {}), ...(sp.tech ? { tech: sp.tech } : {}), ...extra }).toString()
  const days = tally(rows, (r) => r.created_at.slice(0, 10)).sort((a, b) => a[0].localeCompare(b[0]))
  const byClient = tally(rows, (r) => r.infra_clients?.name ?? 'Particuliers')
  const byTech = tally(rows, (r) => (r.assigned_to ? tn.get(r.assigned_to) ?? 'Ancien technicien' : 'Non assigné'))
  return (
    <div className="stack inf-print">
      <div className="a-head no-print"><div><h1 className="h2">Rapports d’infogérance</h1><p>Par jour, par mois ou sur la période de votre choix. Pour le rapport d’une seule demande, ouvrez le ticket puis « Rapport de la demande ».</p></div></div>
      <nav className="tk-tabs no-print" aria-label="Périodes rapides">
        <Link href={`/admin/infogerance/rapports?du=${today}&au=${today}`}>Aujourd’hui</Link>
        <Link href={`/admin/infogerance/rapports?du=${iso(yd)}&au=${iso(yd)}`}>Hier</Link>
        <Link href={`/admin/infogerance/rapports?du=${iso(new Date(now.getFullYear(), now.getMonth(), 1))}&au=${today}`}>Ce mois</Link>
        <Link href={`/admin/infogerance/rapports?du=${iso(pm)}&au=${iso(pme)}`}>Mois dernier</Link>
      </nav>
      <form method="get" className="g-form no-print">
        <label>Du<input type="date" name="du" defaultValue={du} /></label>
        <label>Au<input type="date" name="au" defaultValue={au} /></label>
        {admin && <label>Client<select name="client" defaultValue={sp.client ?? ''}><option value="">Tous</option><option value="part">Particuliers</option>{(clients ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
        {admin && <label>Technicien<select name="tech" defaultValue={sp.tech ?? ''}><option value="">Tous</option>{((techs ?? []) as Tech[]).map((t) => <option key={t.user_id} value={t.user_id}>{t.full_name}</option>)}</select></label>}
        <button className="btn small" type="submit">Afficher</button>
        <PrintButton />
        <a className="btn small ghost" href={`/admin/infogerance/rapports/export?${q({})}`}>Exporter en CSV (Excel)</a>
      </form>
      <div className="a-card g-box">
        <img src="/images/logo.png" alt="Aitech" style={{ height: 40 }} />
        <h2 className="h2">Rapport d’infogérance · du {d10(du)} au {d10(au)}</h2>
        <div className="g-kpis">
          <div className="g-kpi"><span>Demandes reçues</span><b>{rows.length}</b></div>
          <div className="g-kpi good"><span>Résolues ou clôturées</span><b>{resolved}</b></div>
          <div className="g-kpi warn"><span>Encore ouvertes</span><b>{rows.length - resolved}</b></div>
          <div className="g-kpi"><span>Délai moyen de 1re réponse</span><b>{duration(avg(first))}</b></div>
          <div className="g-kpi"><span>Délai moyen de résolution</span><b>{duration(avg(solve))}</b></div>
        </div>
        <div className="inf-cols">
          <Table title="Par statut" rows={tally(rows, (r) => stLabel(r))} />
          <Table title="Par type de demande" rows={tally(rows, (r) => KINDS[r.kind])} />
          <Table title="Par priorité" rows={tally(rows, (r) => PRIORITIES[r.priority])} />
          <Table title="Par client" rows={byClient} />
          <Table title="Par technicien" rows={byTech} />
          {days.length > 1 && <Table title="Par jour" rows={days.map(([d, n]) => [d10(d), n] as [string, number])} />}
        </div>
        <h3 className="h3" style={{ fontSize: 16, marginTop: 16 }}>Détail des demandes</h3>
        <table className="a-table">
          <thead><tr><th>N°</th><th>Reçu le</th><th>Client</th><th>Type</th><th>Sujet</th><th>Statut</th><th>Technicien</th><th>Résolution</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8} className="muted">Aucune demande sur cette période.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="nowrap"><Link href={`/admin/infogerance/${r.id}`}>{r.number}</Link></td><td className="nowrap">{d10(r.created_at)}</td><td>{r.infra_clients?.name ?? 'Particulier'}</td><td>{KINDS[r.kind]}</td>
                <td>{r.subject}</td><td>{stLabel(r)}</td><td>{r.assigned_to ? tn.get(r.assigned_to) ?? '—' : '—'}</td><td className="nowrap">{duration(ms(r.resolved_at, r.created_at))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function Table({ title, rows }: { title: string; rows: [string, number][] }) {
  return (
    <table className="a-table inf-mini"><thead><tr><th>{title}</th><th className="num">Nombre</th></tr></thead>
      <tbody>{rows.length === 0 ? <tr><td colSpan={2} className="muted">—</td></tr> : rows.map(([k, n]) => <tr key={k}><td>{k}</td><td className="num">{n}</td></tr>)}</tbody></table>
  )
}
