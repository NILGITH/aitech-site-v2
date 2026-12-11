import Link from 'next/link'
import { KINDS, KIND_HINT, STATUS, STATUS_TONE, dt, getSession, rpc, sessionToken, type Session, type TicketRow } from '@/lib/infra'
import { logout } from '@/app/infra-actions'
import { OtpForm, TicketForm } from './Forms'

export function Shell({ session, children }: { session: Session | null; children: React.ReactNode }) {
  return (
    <div className="pt">
      <header className="pt-head">
        <img src="/images/logo.png" alt="Aitech" className="pt-logo" />
        {session?.client?.logo_url && <img src={session.client.logo_url} alt={session.client.name} className="pt-logo client" />}
        <span className="pt-sp" />
        {session && <form action={logout}><span className="pt-who">{session.client?.name ?? session.phone}{session.name ? ` · ${session.name}` : ''}</span><button className="pt-link" type="submit">Se déconnecter</button></form>}
      </header>
      <main className="pt-main">{children}</main>
      <footer className="pt-foot">AITECH Côte d’Ivoire · Infogérance et assistance</footer>
    </div>
  )
}

export async function Portal({ slug }: { slug: string }) {
  const session = await getSession()
  // Un lien d'entreprise ne s'ouvre qu'avec une session de cette entreprise.
  const valid = session && (slug ? session.client?.slug === slug : !session.client)
  if (!valid) {
    return (
      <Shell session={null}>
        <section className="pt-hero">
          <h1>{slug ? 'Espace assistance' : 'Assistance AITECH'}</h1>
          <p>{slug ? 'Signalez un problème, demandez une maintenance ou posez une question. Un technicien vous répond.' : 'Un problème informatique, réseau ou de vidéosurveillance ? Faites votre demande, un technicien vous répond.'}</p>
        </section>
        <OtpForm slug={slug} />
      </Shell>
    )
  }
  const t = await sessionToken()
  const list = (await rpc<TicketRow[]>('infra_ticket_list', { p_session: t })) ?? []
  const open = list.filter((x) => x.status !== 'cloture' && x.status !== 'resolu').length
  return (
    <Shell session={session}>
      <section className="pt-hero">
        <h1>{session.client ? `Bonjour ${session.name ?? ''}` : 'Votre espace assistance'}</h1>
        <p>{open ? `${open} demande${open > 1 ? 's' : ''} en cours.` : 'Aucune demande en cours.'}</p>
      </section>
      <div className="pt-grid">
        <TicketForm kinds={KINDS} hints={KIND_HINT} askName={!session.name} />
        <div className="pt-card">
          <h2>Mes demandes</h2>
          {list.length === 0 ? <p className="pt-muted">Vos demandes apparaîtront ici.</p> : (
            <ul className="pt-list">
              {list.map((x) => (
                <li key={x.id}>
                  <Link href={`/assistance/ticket/${x.id}`}>
                    <span className="pt-num">{x.number}</span>
                    <b>{x.subject}</b>
                    <small>{KINDS[x.kind]} · {dt(x.created_at)}{session.client ? ` · ${x.requester_name}` : ''}</small>
                    <span className={`pt-pill ${STATUS_TONE[x.status]}`}>{STATUS[x.status]}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Shell>
  )
}
