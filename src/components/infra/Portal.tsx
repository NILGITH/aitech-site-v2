import Link from 'next/link'
import type { CSSProperties } from 'react'
import { getKinds, STATUS, ticketPath, STATUS_TONE, dt, getSession, rpc, sessionToken, type Brand, type Opt, type Session, type TicketRow } from '@/lib/infra'
import { logout } from '@/app/infra-actions'
import { OtpForm, TicketForm } from './Forms'
import InstallApp from '@/components/InstallApp'
import Entry from './Entry'

type Accent = { accent?: string | null }
function theme(b: Accent | null | undefined): CSSProperties {
  const hex = b?.accent && /^#[0-9a-fA-F]{6}$/.test(b.accent) ? b.accent : '#318CF7'
  const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const lum = (0.299 * r + 0.587 * g + 0.114 * bl) / 255
  return { ['--pt-accent' as string]: hex, ['--pt-on' as string]: lum > 0.6 ? '#0B2545' : '#FFFFFF' }
}

/** Page d'espace : logo AITECH à gauche, logo de l'entreprise à droite. */
export function Shell({ session, brand, children }: { session: Session | null; brand?: (Brand & { slug?: string }) | null; children: React.ReactNode }) {
  const client = session?.client ?? (brand ? { name: brand.name, logo_url: brand.logo_url, accent: brand.accent, hours: brand.hours, help_text: brand.help_text } : null)
  return (
    <div className="pt" style={theme(client)}>
      <header className="pt-head">
        <Link href={session?.client ? `/assistance/${session.client.slug}` : '/assistance'} className="pt-brand"><img src="/images/logo.png" alt="AITECH Côte d’Ivoire" className="pt-logo" /></Link>
        <span className="pt-sp" />
        {client && (client.logo_url ? <img src={client.logo_url} alt={client.name} className="pt-logo client" /> : <span className="pt-cname">{client.name}</span>)}
        {session && <form action={logout}><span className="pt-who">{session.name ?? session.phone ?? session.email}</span><button className="pt-link" type="submit">Se déconnecter</button></form>}
      </header>
      <main className="pt-main">{children}</main>
      <footer className="pt-foot">
        {client?.hours && <span>Support : {client.hours} · </span>}
        {client?.help_text && <span>{client.help_text} · </span>}
        <span>Assistance et infogérance par AITECH Côte d’Ivoire</span>
        <InstallApp className="install-app pt" />
      </footer>
    </div>
  )
}

const AITECH: Brand = { name: 'AITECH Côte d’Ivoire', logo_url: '/images/logo.png', accent: '#318CF7', hours: null, help_text: null, welcome: 'Un problème informatique, réseau ou de vidéosurveillance ? Faites votre demande avec votre numéro WhatsApp : un technicien vous répond et vous suit jusqu’à la résolution.' }
const GAIN = ['Un technicien suit votre demande de bout en bout', 'Échangez par message jusqu’à la résolution', 'Notifications par e-mail et WhatsApp à chaque étape']

export async function Portal({ slug }: { slug: string }) {
  const session = await getSession()
  // Un lien d'entreprise ne s'ouvre qu'avec une session de cette entreprise.
  const valid = session && (slug ? session.client?.slug === slug : !session.client)
  if (!valid) {
    const brand = slug ? await rpc<Brand>('infra_client_brand', { p_slug: slug }) : null
    if (slug && brand) return <Entry slug={slug} brand={brand} />
    if (!slug) return <Entry slug="" brand={AITECH} />
    return (
      <Shell session={null} brand={brand}>
        <section className="pt-login">
          <div className="pt-welcome">
            {brand?.logo_url && <img src={brand.logo_url} alt={brand.name} className="pt-biglogo" />}
            <p className="pt-eyebrow">{brand ? 'Espace assistance dédié' : 'Assistance AITECH'}</p>
            <h1>{brand ? brand.name : 'Besoin d’aide ? Un technicien vous répond.'}</h1>
            <p className="pt-lead">{brand?.welcome || (slug ? 'Signalez un problème, demandez une maintenance, posez une question ou signalez un souci de vidéosurveillance. Votre demande est suivie jusqu’à sa résolution.' : 'Un problème informatique, réseau ou de vidéosurveillance ? Faites votre demande avec votre numéro WhatsApp, un technicien vous répond.')}</p>
            <ul className="pt-gain">{GAIN.map((g) => <li key={g}>{g}</li>)}</ul>
            {brand?.hours && <p className="pt-note">Support : {brand.hours}</p>}
            {brand?.help_text && <p className="pt-note">{brand.help_text}</p>}
          </div>
          <OtpForm slug={slug} domain={brand?.domain} />
        </section>
      </Shell>
    )
  }
  const t = await sessionToken()
  const list = (await rpc<TicketRow[]>('infra_ticket_list', { p_session: t })) ?? []
  const options = (await rpc<Opt[]>('infra_options_list', {})) ?? []
  const kinds = (await getKinds()).filter((k) => k.active)
  const active = list.filter((x) => x.status !== 'cloture' && x.status !== 'resolu')
  const past = list.filter((x) => x.status === 'cloture' || x.status === 'resolu')
  const item = (x: TicketRow) => (
    <li key={x.id}>
      <Link href={`/assistance/ticket/${x.id}`}>
        <span className="pt-num">{x.number}</span>
        <b>{x.subject}</b>
        <small>{ticketPath(x)} · {dt(x.created_at)}{session.client ? ` · ${x.requester_name}` : ''}</small>
        <span className={`pt-pill ${STATUS_TONE[x.status]}`}>{STATUS[x.status]}</span>
      </Link>
    </li>
  )
  return (
    <Shell session={session}>
      <section className="pt-dash">
        <div>
          <p className="pt-eyebrow">{session.client ? session.client.name : 'Assistance AITECH'}</p>
          <h1>{session.client ? `Bonjour ${session.name ?? ''}`.trim() : 'Votre espace assistance'}</h1>
          <p className="pt-lead">{session.client?.welcome || (active.length ? `${active.length} demande${active.length > 1 ? 's' : ''} en cours de traitement.` : 'Aucune demande en cours. Décrivez votre besoin, nous nous en occupons.')}</p>
        </div>
        <div className="pt-stats">
          <div><b>{active.length}</b><span>En cours</span></div>
          <div><b>{past.length}</b><span>Terminées</span></div>
          <div><b>{list.length}</b><span>Au total</span></div>
        </div>
      </section>
      <div className="pt-grid">
        <TicketForm kinds={Object.fromEntries(kinds.map((k) => [k.slug, k.label]))} hints={Object.fromEntries(kinds.map((k) => [k.slug, k.hint ?? '']))} icons={Object.fromEntries(kinds.map((k) => [k.slug, k.icon]))} options={options} askName={!session.name} />
        <div className="pt-col">
          <div className="pt-card">
            <h2>Demandes en cours</h2>
            {active.length === 0 ? <p className="pt-muted">Vos demandes en cours apparaîtront ici avec leur avancement.</p> : <ul className="pt-list">{active.map(item)}</ul>}
          </div>
          {past.length > 0 && (
            <div className="pt-card">
              <h2>Demandes terminées</h2>
              <ul className="pt-list">{past.map(item)}</ul>
            </div>
          )}
          {(session.client?.hours || session.client?.help_text) && (
            <div className="pt-card pt-info"><h2>Bon à savoir</h2>{session.client?.hours && <p>Support : {session.client.hours}</p>}{session.client?.help_text && <p>{session.client.help_text}</p>}</div>
          )}
        </div>
      </div>
    </Shell>
  )
}
