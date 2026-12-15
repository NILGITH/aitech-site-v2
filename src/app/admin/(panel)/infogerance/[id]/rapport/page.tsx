import { notFound } from 'next/navigation'
import { sessionClient } from '@/lib/supabase'
import { KINDS, PRIORITIES, dt, duration, stLabel, ticketPath, getKinds } from '@/lib/infra'
import { requireInfra, TICKET_COLS, type AdminEvent, type AdminTicket, type Tech } from '@/lib/infra-admin'
import PrintButton from '@/components/PrintButton'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Rapport de la demande' }

export default async function Rapport({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ interne?: string }> }) {
  await getKinds()
  await requireInfra()
  const [{ id }, { interne }] = await Promise.all([params, searchParams])
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound()
  const db = (await sessionClient())!
  const [{ data }, { data: evs }, { data: techs }] = await Promise.all([
    db.from('infra_tickets').select(`${TICKET_COLS}, infra_clients(name)`).eq('id', id).maybeSingle(),
    db.from('infra_events').select('id, kind, side, author, body, internal, created_at').eq('ticket_id', id).order('created_at'),
    db.rpc('infra_techs'),
  ])
  if (!data) notFound()
  const t = data as unknown as AdminTicket & { infra_clients: { name: string } | null }
  const withInternal = interne === '1'
  const events = ((evs ?? []) as AdminEvent[]).filter((e) => (withInternal || !e.internal) && (e.kind === 'message' || e.kind === 'statut' || e.kind === 'note' || (withInternal && e.kind === 'assignation')))
  const tech = ((techs ?? []) as Tech[]).find((x) => x.user_id === t.assigned_to)
  const wait = t.first_response_at ? new Date(t.first_response_at).getTime() - new Date(t.created_at).getTime() : null
  const total = t.resolved_at ? new Date(t.resolved_at).getTime() - new Date(t.created_at).getTime() : null
  return (
    <div className="stack inf-print">
      <div className="no-print qe-bar">
        <PrintButton />
        <a className="btn small ghost" href={`/admin/infogerance/${id}/rapport${withInternal ? '' : '?interne=1'}`}>{withInternal ? 'Version client (sans notes internes)' : 'Version interne (avec notes internes)'}</a>
        <a className="btn small ghost" href={`/admin/infogerance/${id}`}>Retour au ticket</a>
      </div>
      <div className="a-card g-box">
        <img src="/images/logo.png" alt="Aitech" style={{ height: 44 }} />
        <h1 className="h2">Rapport d’intervention · {t.number}</h1>
        <table className="a-table"><tbody>
          <tr><th>Client</th><td>{t.infra_clients?.name ?? 'Particulier'}</td><th>Demandeur</th><td>{t.requester_name}{t.requester_phone ? ` · ${t.requester_phone}` : ''}</td></tr>
          <tr><th>Type</th><td>{ticketPath(t)}</td><th>Priorité</th><td>{PRIORITIES[t.priority]}</td></tr>
          <tr><th>Reçu le</th><td>{dt(t.created_at)}</td><th>Technicien</th><td>{tech?.full_name ?? '—'}</td></tr>
          <tr><th>Statut</th><td>{stLabel(t)}</td><th>Délais</th><td>1re réponse : {duration(wait)} · résolution : {duration(total)}</td></tr>
          <tr><th>Clôturé le</th><td>{dt(t.closed_at)}</td><th>Résolu le</th><td>{dt(t.resolved_at)}</td></tr>
        </tbody></table>
        <h2 className="h3" style={{ fontSize: 17, marginTop: 18 }}>Sujet</h2>
        <p><strong>{t.subject}</strong></p>
        <p style={{ whiteSpace: 'pre-wrap' }}>{t.description}</p>
        <h2 className="h3" style={{ fontSize: 17 }}>Solution apportée</h2>
        <p style={{ whiteSpace: 'pre-wrap' }}>{t.resolution ?? 'Pas encore de solution enregistrée.'}</p>
        <h2 className="h3" style={{ fontSize: 17 }}>Déroulé</h2>
        <ol className="inf-tl">{events.map((e) => <li key={e.id} className={e.side}><small>{e.side === 'client' ? e.author : 'AITECH'} · {dt(e.created_at)}{e.internal ? ' · interne' : ''}</small><p>{e.body}</p></li>)}</ol>
      </div>
    </div>
  )
}
