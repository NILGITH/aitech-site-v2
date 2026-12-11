import Link from 'next/link'
import { notFound } from 'next/navigation'
import { sessionClient } from '@/lib/supabase'
import { KINDS, STATUS_TONE, dt, stLabel, ticketPath } from '@/lib/infra'
import { requireInfra } from '@/lib/infra-admin'
import LinkPanel from '@/components/infra/LinkPanel'
import ImageField from '@/components/ImageField'
import { addContact, saveClient, sendClientLink, toggleClient, toggleContact } from '@/app/infra-admin-actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Entreprise cliente' }

type Client = { welcome: string | null; accent: string | null; hours: string | null; help_text: string | null; id: string; name: string; slug: string; domain: string | null; logo_url: string | null; notes: string | null; active: boolean }
type Contact = { id: string; name: string; phone: string | null; email: string | null; active: boolean }
type T = { id: string; number: string; kind: string; subject: string; status: string; archived_at: string | null; created_at: string; requester_name: string }

export default async function Entreprise({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; ok?: string; err?: string }> }) {
  await requireInfra()
  const [{ id }, { tab = 'tickets', ok, err }] = await Promise.all([params, searchParams])
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound()
  const db = (await sessionClient())!
  const [{ data: c }, { data: ct }, { data: tk }] = await Promise.all([
    db.from('infra_clients').select('id, name, slug, domain, logo_url, notes, active, welcome, accent, hours, help_text').eq('id', id).maybeSingle(),
    db.from('infra_contacts').select('id, name, phone, email, active').eq('client_id', id).order('name'),
    db.from('infra_tickets').select('id, number, kind, subject, status, archived_at, created_at, requester_name').eq('client_id', id).order('created_at', { ascending: false }).limit(300),
  ])
  if (!c) notFound()
  const client = c as Client
  const contacts = (ct ?? []) as Contact[]
  const tickets = (tk ?? []) as T[]
  const open = tickets.filter((t) => !['resolu', 'cloture'].includes(t.status)).length
  const path = `/assistance/${client.slug}`
  const tabs: [string, string, number | null][] = [['tickets', 'Tickets', tickets.length], ['contacts', 'Contacts autorisés', contacts.length], ['reglages', 'Réglages', null]]
  return (
    <div className="stack">
      <p><Link href="/admin/infogerance/clients">← Clients et liens d’accès</Link></p>
      {ok && <p className="g-ok" role="status">{ok}</p>}
      {err && <p className="g-err" role="alert">{err}</p>}
      <section className="ent-card" style={{ opacity: client.active ? 1 : 0.75 }}>
        <div className="ent-head">
          <div className="ent-logo">{client.logo_url ? <img src={client.logo_url} alt={client.name} /> : <span>{client.name.slice(0, 2).toUpperCase()}</span>}</div>
          <div><p className="ent-eyebrow">Entreprise cliente{!client.active && ' · lien désactivé'}</p><h1 className="ent-name">{client.name}</h1><p className="ent-sub">{client.domain ?? 'Sans nom de domaine'}</p></div>
        </div>
        <div className="ent-stats">
          <div><b>{tickets.length}</b><span>Tickets</span></div>
          <div><b>{open}</b><span>En cours</span></div>
          <div><b>{contacts.filter((x) => x.active).length}</b><span>Contacts autorisés</span></div>
          <div><b>{tickets.filter((t) => t.status === 'cloture').length}</b><span>Clôturés</span></div>
        </div>
        <LinkPanel path={path}>
          <form action={sendClientLink}><input type="hidden" name="id" value={client.id} /><button className="ent-btn" type="submit">Envoyer le lien</button></form>
        </LinkPanel>
        <p className="ent-note">Ce lien est propre à {client.name} : seuls ses contacts enregistrés peuvent s’y connecter et chacun ne voit que les tickets de son entreprise.</p>
      </section>
      <nav className="ent-tabs" aria-label="Rubriques">
        {tabs.map(([k, l, n]) => <Link key={k} href={`/admin/infogerance/clients/${id}?tab=${k}`} aria-current={tab === k ? 'page' : undefined}>{l}{n != null && <span>{n}</span>}</Link>)}
      </nav>

      {tab === 'tickets' && (
        <div className="a-card"><div className="scroll"><table className="a-table">
          <thead><tr><th>Ticket</th><th>Type</th><th>Demandeur</th><th>Statut</th><th>Reçu le</th></tr></thead>
          <tbody>
            {tickets.length === 0 && <tr><td colSpan={5} className="muted" style={{ padding: 18 }}>Aucun ticket pour cette entreprise.</td></tr>}
            {tickets.map((t) => (
              <tr key={t.id}><td><Link href={`/admin/infogerance/${t.id}`}><strong>{t.number}</strong></Link><span className="a-sub">{t.subject}</span></td><td>{ticketPath(t)}</td><td>{t.requester_name}</td>
                <td><span className={`a-pill ${t.archived_at ? 'off' : STATUS_TONE[t.status]}`}>{stLabel(t)}</span></td><td className="nowrap">{dt(t.created_at)}</td></tr>
            ))}
          </tbody>
        </table></div></div>
      )}

      {tab === 'contacts' && (
        <div className="stack">
          <div className="a-card"><div className="scroll"><table className="a-table">
            <thead><tr><th>Contact</th><th>WhatsApp</th><th>E-mail</th><th></th></tr></thead>
            <tbody>
              {contacts.length === 0 && <tr><td colSpan={4} className="muted" style={{ padding: 18 }}>Aucun contact : personne ne peut encore se connecter.</td></tr>}
              {contacts.map((x) => (
                <tr key={x.id} style={{ opacity: x.active ? 1 : 0.5 }}><td>{x.name}</td><td>{x.phone ?? '—'}</td><td>{x.email ?? '—'}</td>
                  <td><form action={toggleContact}><input type="hidden" name="id" value={x.id} /><input type="hidden" name="client_id" value={id} /><input type="hidden" name="active" value={x.active ? '0' : '1'} /><button className="a-copy" type="submit">{x.active ? 'Retirer l’accès' : 'Rétablir'}</button></form></td></tr>
              ))}
            </tbody>
          </table></div></div>
          <form action={addContact} className="a-card g-box g-form">
            <input type="hidden" name="client_id" value={id} />
            <label>Nom *<input name="name" required /></label>
            <label>Numéro WhatsApp<input name="phone" type="tel" /></label>
            <label>E-mail<input name="email" type="email" /></label>
            <button className="btn small" type="submit">Ajouter ce contact</button>
          </form>
        </div>
      )}

      {tab === 'reglages' && (
        <div className="stack">
          <form action={saveClient} className="a-card g-box g-form">
            <input type="hidden" name="id" value={client.id} />
            <label>Entreprise *<input name="name" defaultValue={client.name} required /></label>
            <label>Nom de domaine<input name="domain" defaultValue={client.domain ?? ''} /></label>
            <label>Nom du lien<input name="slug" defaultValue={client.slug} /></label>
            <label className="wide">Notes internes<input name="notes" defaultValue={client.notes ?? ''} /></label>
            <label className="wide">Message d’accueil sur la page de connexion<input name="welcome" defaultValue={client.welcome ?? ''} maxLength={400} placeholder="Ex. : Bienvenue sur l’espace assistance de votre société." /></label>
            <label>Couleur de l’espace<input name="accent" type="color" defaultValue={client.accent ?? '#318CF7'} /></label>
            <label>Horaires du support affichés<input name="hours" defaultValue={client.hours ?? ''} maxLength={160} placeholder="Lun-Ven 8h-17h · Urgences : 7j/7" /></label>
            <label className="wide">Information utile (urgence, contact, consigne)<input name="help_text" defaultValue={client.help_text ?? ''} maxLength={400} placeholder="Ex. : En cas de coupure totale, appelez le 07 00 00 00 00." /></label>
            <ImageField id={`logo-${client.id}`} name="logo_url" label="Logo (affiché dans l’espace de l’entreprise)" value={client.logo_url ?? ''} folder="infogerance" />
            <button className="btn small" type="submit">Enregistrer</button>
          </form>
          <p className="muted" style={{ fontSize: 12.5 }}>Changer le nom du lien invalide l’ancien : renvoyez le nouveau lien aux contacts.</p>
          <form action={toggleClient} className="a-card g-box g-mini">
            <input type="hidden" name="id" value={client.id} /><input type="hidden" name="active" value={client.active ? '0' : '1'} />
            <span>{client.active ? 'Désactiver le lien coupe immédiatement l’accès de toute l’entreprise.' : 'Le lien est désactivé : plus personne ne peut se connecter.'}</span>
            <button className="btn small ghost" type="submit">{client.active ? 'Désactiver le lien' : 'Réactiver le lien'}</button>
          </form>
        </div>
      )}
    </div>
  )
}
