import Link from 'next/link'
import { notFound } from 'next/navigation'
import { sessionClient } from '@/lib/supabase'
import { KINDS, PRIORITIES, STATUS, STATUS_TONE, dt, duration } from '@/lib/infra'
import { requireInfra, TICKET_COLS, type AdminEvent, type AdminTicket, type Tech } from '@/lib/infra-admin'
import { assignTicket, changeStatus, replyTicket } from '@/app/infra-admin-actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Ticket' }

export default async function Ticket({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { admin } = await requireInfra()
  const [{ id }, { ok, err }] = await Promise.all([params, searchParams])
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound()
  const db = (await sessionClient())!
  const [{ data }, { data: evs }, { data: techs }] = await Promise.all([
    db.from('infra_tickets').select(`${TICKET_COLS}, infra_clients(name, slug)`).eq('id', id).maybeSingle(),
    db.from('infra_events').select('id, kind, side, author, body, internal, created_at').eq('ticket_id', id).order('created_at'),
    db.rpc('infra_techs'),
  ])
  if (!data) notFound()
  const t = data as unknown as AdminTicket & { infra_clients: { name: string; slug: string } | null }
  const events = (evs ?? []) as AdminEvent[]
  const list = (techs ?? []) as Tech[]
  const tech = list.find((x) => x.user_id === t.assigned_to)
  const closed = t.status === 'cloture'
  const wait = t.first_response_at ? new Date(t.first_response_at).getTime() - new Date(t.created_at).getTime() : null
  const total = t.resolved_at ? new Date(t.resolved_at).getTime() - new Date(t.created_at).getTime() : null
  return (
    <div className="stack">
      <div className="a-head"><div><p><Link href="/admin/infogerance">← Tickets</Link></p><h1 className="h2">{t.number} · {t.subject}</h1>
        <p><span className={`a-pill ${STATUS_TONE[t.status]}`}>{STATUS[t.status]}</span> {KINDS[t.kind]} · priorité {PRIORITIES[t.priority].toLowerCase()} · reçu le {dt(t.created_at)}</p></div>
        <div className="qe-bar"><Link className="btn small ghost" href={`/admin/infogerance/${id}/rapport`}>Rapport de la demande</Link></div></div>
      {ok && <p className="g-ok" role="status">{ok}</p>}
      {err && <p className="g-err" role="alert">{err}</p>}
      <div className="g-kpis">
        <div className="g-kpi"><span>Client</span><b style={{ fontSize: 16 }}>{t.infra_clients?.name ?? 'Particulier'}</b></div>
        <div className="g-kpi"><span>Demandeur</span><b style={{ fontSize: 16 }}>{t.requester_name}</b><small>{[t.requester_phone, t.requester_email].filter(Boolean).join(' · ')}</small></div>
        <div className="g-kpi"><span>Technicien</span><b style={{ fontSize: 16 }}>{tech?.full_name ?? 'Non assigné'}</b></div>
        <div className="g-kpi"><span>1re réponse · résolution</span><b style={{ fontSize: 16 }}>{duration(wait)} · {duration(total)}</b></div>
      </div>
      <div className="a-card g-box"><h2 className="h3" style={{ fontSize: 17 }}>Demande</h2><p style={{ whiteSpace: 'pre-wrap' }}>{t.description}</p>
        {t.resolution && <p><strong>Solution :</strong> <span style={{ whiteSpace: 'pre-wrap' }}>{t.resolution}</span></p>}</div>
      {!closed && (
        <div className="g-kpis" style={{ alignItems: 'start' }}>
          {admin && (
            <form action={assignTicket} className="a-card g-box g-form" style={{ gridTemplateColumns: '1fr' }}>
              <input type="hidden" name="id" value={id} />
              <strong>{t.assigned_to ? 'Réassigner' : 'Assigner à un technicien'}</strong>
              <label>Technicien<select name="tech" defaultValue={t.assigned_to ?? ''} required><option value="" disabled>Choisir…</option>{list.map((x) => <option key={x.user_id} value={x.user_id}>{x.full_name}{x.phone ? '' : ' (sans numéro WhatsApp)'}</option>)}</select></label>
              <label>Consigne (facultatif)<input name="note" maxLength={500} placeholder="Ex. : passer avant midi" /></label>
              <button className="btn small" type="submit">Assigner et prévenir</button>
            </form>
          )}
          <form action={changeStatus} className="a-card g-box g-form" style={{ gridTemplateColumns: '1fr' }}>
            <input type="hidden" name="id" value={id} />
            <strong>Changer le statut</strong>
            <label>Statut<select name="status" defaultValue={t.status}>{Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label>Solution ou précision<textarea name="note" rows={3} placeholder="Obligatoire pour « Résolu » ou « Clôturé » : ce qui a été fait. Visible par le client." /></label>
            <button className="btn small" type="submit">Enregistrer</button>
          </form>
        </div>
      )}
      <div className="a-card g-box">
        <h2 className="h3" style={{ fontSize: 17 }}>Historique</h2>
        {events.length === 0 ? <p className="muted">Aucun échange.</p> : (
          <ol className="inf-tl">
            {events.map((e) => (
              <li key={e.id} className={`${e.side}${e.internal ? ' internal' : ''}`}>
                <small>{e.side === 'client' ? e.author : 'Équipe'} · {dt(e.created_at)}{e.internal ? ' · interne, invisible pour le client' : ''}</small>
                <p>{e.body}</p>
              </li>
            ))}
          </ol>
        )}
        {!closed && (
          <form action={replyTicket} className="g-form" style={{ marginTop: 14 }}>
            <input type="hidden" name="id" value={id} />
            <label className="wide">Répondre au client ou noter<textarea name="body" rows={3} required /></label>
            <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><input type="checkbox" name="internal" style={{ minHeight: 0 }} /> Note interne (le client ne la voit pas)</label>
            <button className="btn small" type="submit">Envoyer</button>
          </form>
        )}
      </div>
    </div>
  )
}
