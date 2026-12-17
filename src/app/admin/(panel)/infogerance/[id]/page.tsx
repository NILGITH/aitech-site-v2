import Link from 'next/link'
import { notFound } from 'next/navigation'
import { sessionClient } from '@/lib/supabase'
import { KINDS, PRIORITIES, STATUS, STATUS_TONE, dt, duration, stLabel, ticketPath, getKinds } from '@/lib/infra'
import { ChatLog, Composer, type ChatEvent } from '@/components/infra/Chat'
import { requireInfra, TICKET_COLS, type AdminEvent, type AdminTicket, type Tech } from '@/lib/infra-admin'
import { assignTicket, changeStatus, replyTicket, ticketToTask } from '@/app/infra-admin-actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Ticket' }

export default async function Ticket({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await getKinds()
  const { admin } = await requireInfra()
  const [{ id }, { ok, err }] = await Promise.all([params, searchParams])
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound()
  const db = (await sessionClient())!
  const [{ data }, { data: evs }, { data: techs }] = await Promise.all([
    db.from('infra_tickets').select(`${TICKET_COLS}, infra_clients(name, slug)`).eq('id', id).maybeSingle(),
    db.from('infra_events').select('id, kind, side, author, body, internal, created_at, files').eq('ticket_id', id).order('created_at'),
    db.rpc('infra_techs'),
  ])
  if (!data) notFound()
  const t = data as unknown as AdminTicket & { infra_clients: { name: string; slug: string } | null }
  const events = (evs ?? []) as AdminEvent[]
  const list = (techs ?? []) as Tech[]
  const tech = list.find((x) => x.user_id === t.assigned_to)
  const closed = t.status === 'cloture'
  const archived = Boolean(t.archived_at)
  const chat: ChatEvent[] = [
    { key: 'desc', kind: 'message', side: 'client', author: t.requester_name, body: t.description, at: t.created_at },
    ...events.filter((e) => e.kind !== 'creation').map((e) => ({ key: e.id, kind: e.kind, side: e.side as 'client' | 'equipe', author: e.side === 'client' ? e.author : 'AITECH', body: e.body, at: e.created_at, internal: e.internal, files: e.files })),
  ]
  const wait = t.first_response_at ? new Date(t.first_response_at).getTime() - new Date(t.created_at).getTime() : null
  const total = t.resolved_at ? new Date(t.resolved_at).getTime() - new Date(t.created_at).getTime() : null
  return (
    <div className="stack">
      <div className="a-head"><div><p><Link href="/admin/infogerance">← Tickets</Link></p><h1 className="h2">{t.number} · {t.subject}</h1>
        <p><span className={`a-pill ${archived ? 'off' : STATUS_TONE[t.status]}`}>{stLabel(t)}</span> {ticketPath(t)} · priorité {PRIORITIES[t.priority].toLowerCase()} · reçu le {dt(t.created_at)}</p></div>
        <div className="qe-bar"><Link className="btn small ghost" href={`/admin/infogerance/${id}/rapport`}>Rapport de la demande</Link></div></div>
      {ok && <p className="g-ok" role="status">{ok}</p>}
      {err && <p className="g-err" role="alert">{err}</p>}
      <div className="g-kpis">
        <div className="g-kpi"><span>Client</span><b style={{ fontSize: 16 }}>{t.infra_clients?.name ?? 'Particulier'}</b></div>
        <div className="g-kpi"><span>Demandeur</span><b style={{ fontSize: 16 }}>{t.requester_name}</b><small>{[t.requester_phone, t.requester_email].filter(Boolean).join(' · ')}</small></div>
        <div className="g-kpi"><span>Technicien</span><b style={{ fontSize: 16 }}>{tech?.full_name ?? (t.auto_assigned_at ? 'Équipe maintenance (auto)' : 'Non assigné')}</b></div>
        <div className="g-kpi"><span>1re réponse · résolution</span><b style={{ fontSize: 16 }}>{duration(wait)} · {duration(total)}</b></div>
      </div>
      <div className="a-card g-box"><h2 className="h3" style={{ fontSize: 17 }}>Demande</h2><p style={{ whiteSpace: 'pre-wrap' }}>{t.description}</p>
        {t.resolution && <p><strong>Solution :</strong> <span style={{ whiteSpace: 'pre-wrap' }}>{t.resolution}</span></p>}</div>
      {!closed && !archived && (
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
          <form action={ticketToTask} className="a-card g-box g-form" style={{ gridTemplateColumns: '1fr' }}>
            <input type="hidden" name="id" value={id} />
            <strong>Convertir en tâche</strong>
            {admin && <label>Pour<select name="who" defaultValue=""><option value="">Moi</option>{list.map((x) => <option key={x.user_id} value={x.user_id}>{x.full_name}</option>)}</select></label>}
            <label>Jour de réalisation<input type="date" name="day" /></label>
            <label>Échéance<input type="date" name="due" /></label>
            <button className="btn small" type="submit">Créer la tâche</button>
          </form>
          <form action={changeStatus} className="a-card g-box g-form" style={{ gridTemplateColumns: '1fr' }}>
            <input type="hidden" name="id" value={id} />
            <strong>Changer le statut</strong>
            <label>Statut<select name="status" defaultValue={t.status}>{Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label>Solution ou précision<textarea name="note" rows={3} placeholder="Obligatoire pour « Résolu » ou « Clôturé » : ce qui a été fait. Visible par le client." /></label>
            <button className="btn small" type="submit">Enregistrer</button>
          </form>
        </div>
      )}
      {closed && !archived && (
        <form action={changeStatus} className="a-card g-box g-mini">
          <input type="hidden" name="id" value={id} /><input type="hidden" name="status" value="archive" />
          <span>Ticket clôturé. Le seul statut possible est maintenant « Archivé ».</span>
          <button className="btn small" type="submit">Archiver le ticket</button>
        </form>
      )}
      {archived && <p className="notice">Ticket archivé le {dt(t.archived_at)}. Il reste consultable, sans modification possible.</p>}
      <div className="a-card g-box">
        <h2 className="h3" style={{ fontSize: 17 }}>Conversation avec le client</h2>
        <ChatLog events={chat} me="equipe" live={!closed} admin />
        {closed ? <p className="muted" style={{ marginTop: 10 }}>La conversation est terminée : le ticket est clôturé.</p>
          : t.assigned_to || t.auto_assigned_at ? <Composer action={replyTicket} id={id} internalOption placeholder="Répondez au client. La conversation continue jusqu’à la clôture du ticket." />
          : <p className="muted" style={{ marginTop: 10 }}>Assignez d’abord le ticket à un technicien pour ouvrir la conversation avec le client.</p>}
      </div>
    </div>
  )
}
