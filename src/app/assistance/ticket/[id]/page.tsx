import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { Shell } from '@/components/infra/Portal'
import { ChatLog, Composer, type ChatEvent } from '@/components/infra/Chat'
import { addComment } from '@/app/infra-actions'
import { KINDS, PRIORITIES, STATUS, STATUS_TONE, dt, getSession, rpc, sessionToken, type TicketFull, ticketPath, getKinds } from '@/lib/infra'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Ma demande', robots: { index: false, follow: false } }

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  await getKinds()
  const [{ id }, { ok }] = await Promise.all([params, searchParams])
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound()
  const session = await getSession()
  if (!session) redirect('/assistance')
  const data = await rpc<TicketFull>('infra_ticket_get', { p_session: await sessionToken(), p_id: id })
  if (!data) notFound()
  const { ticket: t, events } = data
  const chat: ChatEvent[] = [
    { key: 'desc', kind: 'message', side: 'client', author: t.requester_name, body: t.description, at: t.created_at },
    ...events.map((e, i) => ({ key: `e${i}`, kind: e.kind, side: e.side, author: e.author, body: e.body, at: e.created_at, files: e.files })),
  ]
  const rank = ({ ouvert: 0, assigne: 1, en_cours: 2, en_attente: 2, resolu: 3, cloture: 4 } as Record<string, number>)[t.status] ?? 0
  const steps = ['Reçue', 'Prise en charge', 'En cours', 'Résolue', 'Clôturée']
  const home = session.client ? `/assistance/${session.client.slug}` : '/assistance'
  return (
    <Shell session={session}>
      <p><Link href={home} className="pt-link">← Mes demandes</Link></p>
      {ok && <p className="pt-msg" role="status">Votre demande est enregistrée. Vous recevrez une notification à chaque étape.</p>}
      <div className="pt-card">
        <div className="pt-row"><span className="pt-num">{t.number}</span><span className={`pt-pill ${STATUS_TONE[t.status]}`}>{STATUS[t.status]}</span></div>
        <h1 className="pt-h1">{t.subject}</h1>
        <ol className="pt-steps" aria-label="Avancement de la demande">{steps.map((l, i) => <li key={l} className={i <= rank ? 'on' : ''} aria-current={i === rank ? 'step' : undefined}>{l}</li>)}</ol>
        <p className="pt-muted">{ticketPath(t)} · Urgence {PRIORITIES[t.priority].toLowerCase()} · {dt(t.created_at)}{t.technician ? ` · Technicien : ${t.technician}` : ''}</p>
        <p style={{ whiteSpace: 'pre-wrap' }}>{t.description}</p>
        {t.resolution && <div className="pt-res"><b>Solution apportée</b><p style={{ whiteSpace: 'pre-wrap', margin: '4px 0 0' }}>{t.resolution}</p></div>}
      </div>
      <div className="pt-card">
        <h2>Conversation</h2>
        <p className="pt-muted">{t.status === 'cloture' ? 'La conversation est terminée : la demande est clôturée.' : 'Échangez ici avec le technicien jusqu’à la clôture de votre demande. Les nouveaux messages s’affichent automatiquement.'}</p>
        <ChatLog me="client" live={t.status !== 'cloture'} events={chat} />
        {t.status === 'cloture' ? <p className="pt-muted">Pour un nouveau sujet, créez une nouvelle demande.</p> : <Composer action={addComment} id={t.id} placeholder="Écrivez votre message au technicien…" />}
      </div>
    </Shell>
  )
}
