import Link from 'next/link'
import { notFound } from 'next/navigation'
import { sessionClient } from '@/lib/supabase'
import { KINDS, STATUS_TONE, dt, stLabel, ticketPath, getKinds } from '@/lib/infra'
import { requireInfra } from '@/lib/infra-admin'
import { can, getAccess } from '@/lib/access'
import { createLetter } from '@/app/letters-actions'
import LinkPanel from '@/components/infra/LinkPanel'
import ImageField from '@/components/ImageField'
import { addContact, archiveClient, deleteClient, regenerateLink, saveClient, sendClientLink, toggleClient, toggleContact, updateContact, deleteContact } from '@/app/infra-admin-actions'

export const maxDuration = 60
export const dynamic = 'force-dynamic'
export const metadata = { title: 'Entreprise cliente' }

type Client = { welcome: string | null; accent: string | null; hours: string | null; help_text: string | null; id: string; name: string; slug: string; domain: string | null; logo_url: string | null; notes: string | null; active: boolean; archived_at: string | null }
type Contact = { id: string; name: string; phone: string | null; email: string | null; active: boolean }
type T = { id: string; number: string; kind: string; subject: string; status: string; archived_at: string | null; created_at: string; requester_name: string }

export default async function Entreprise({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; ok?: string; err?: string }> }) {
  await getKinds()
  await requireInfra()
  const [{ id }, { tab = 'tickets', ok, err }] = await Promise.all([params, searchParams])
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound()
  const db = (await sessionClient())!
  const [{ data: c }, { data: ct }, { data: tk }] = await Promise.all([
    db.from('infra_clients').select('id, name, slug, domain, logo_url, notes, active, archived_at, welcome, accent, hours, help_text').eq('id', id).maybeSingle(),
    db.from('infra_contacts').select('id, name, phone, email, active').eq('client_id', id).order('name'),
    db.from('infra_tickets').select('id, number, kind, subject, status, archived_at, created_at, requester_name').eq('client_id', id).order('created_at', { ascending: false }).limit(300),
  ])
  if (!c) notFound()
  const client = c as Client
  const acc = await getAccess()
  const mayLetter = !!acc && (can(acc, 'courriers') || can(acc, 'courriers_valider'))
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
          <div><p className="ent-eyebrow">Entreprise cliente{client.archived_at ? ' · archivée' : !client.active && ' · lien désactivé'}</p><h1 className="ent-name">{client.name}</h1><p className="ent-sub">{client.domain ?? 'Sans nom de domaine'}</p></div>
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
        <p className="ent-note">Ce lien est propre à {client.name} : on s’y connecte avec une adresse e-mail de son nom de domaine{client.domain ? ` (@${client.domain})` : ''}, et chacun ne voit que les tickets de son entreprise.</p>
      </section>
      <nav className="ent-tabs" aria-label="Rubriques">
        {tabs.map(([k, l, n]) => <Link key={k} href={`/admin/infogerance/clients/${id}?tab=${k}`} aria-current={tab === k ? 'page' : undefined}>{l}{n != null && <span>{n}</span>}</Link>)}
      </nav>
      {mayLetter && (
        <form action={createLetter} className="qe-bar" style={{ margin: '10px 0' }}>
          <input type="hidden" name="kind" value="client" /><input type="hidden" name="ref_type" value="infra_client" /><input type="hidden" name="ref_id" value={client.id} />
          <input type="hidden" name="client_name" value={client.name} />
          <input type="hidden" name="recipient_name" value={contacts.find((x) => x.active)?.name ?? ''} /><input type="hidden" name="email" value={contacts.find((x) => x.active && x.email)?.email ?? ''} />
          <input type="hidden" name="context" value={`Courrier à notre client d’infogérance ${client.name} (abonnement d’infogérance AITECH). ${tickets.length} tickets au total.`} />
          <button className="btn small ghost" type="submit">Rédiger un courrier à ce client (IA)</button>
        </form>
      )}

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
            <thead><tr><th style={{ width: 36 }}></th><th>Contact</th><th>WhatsApp</th><th>E-mail</th><th></th></tr></thead>
            <tbody>
              {contacts.length === 0 && <tr><td colSpan={5} className="muted" style={{ padding: 18 }}>Aucun contact enregistré. C’est facultatif : toute adresse e-mail du nom de domaine peut se connecter.</td></tr>}
              {contacts.map((x) => (
                <tr key={x.id} style={{ opacity: x.active ? 1 : 0.6 }}>
                  <td><input type="checkbox" name="contact" value={x.id} form="send-link" defaultChecked={x.active} disabled={!x.active} aria-label={`Envoyer le lien à ${x.name}`} style={{ width: 18, height: 18 }} /></td>
                  <td>{x.name}</td><td>{x.phone ?? '—'}</td><td>{x.email ?? '—'}</td>
                  <td>
                    <details>
                      <summary className="a-copy" style={{ cursor: 'pointer', display: 'inline-block' }}>Modifier</summary>
                      <form action={updateContact} className="g-form" style={{ marginTop: 8, minWidth: 260 }}>
                        <input type="hidden" name="id" value={x.id} /><input type="hidden" name="client_id" value={id} />
                        <label>Nom *<input name="name" defaultValue={x.name} required /></label>
                        <label>Numéro WhatsApp<input name="phone" type="tel" defaultValue={x.phone ?? ''} /></label>
                        <label>E-mail<input name="email" type="email" defaultValue={x.email ?? ''} /></label>
                        <button className="btn small" type="submit">Enregistrer</button>
                      </form>
                      <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                        <form action={toggleContact}><input type="hidden" name="id" value={x.id} /><input type="hidden" name="client_id" value={id} /><input type="hidden" name="active" value={x.active ? '0' : '1'} /><button className="a-copy" type="submit">{x.active ? 'Retirer l’accès' : 'Rétablir'}</button></form>
                        <form action={deleteContact}><input type="hidden" name="id" value={x.id} /><input type="hidden" name="client_id" value={id} /><button className="a-danger" type="submit">Supprimer ce contact</button></form>
                      </div>
                    </details>
                  </td></tr>
              ))}
            </tbody>
          </table></div></div>
          {contacts.some((x) => x.active) && (
            <form id="send-link" action={sendClientLink} className="a-card g-box g-form">
              <input type="hidden" name="id" value={client.id} /><input type="hidden" name="chosen" value="1" />
              <p className="wide" style={{ margin: 0 }}><b>Envoyer le lien d’accès</b> aux contacts cochés ci-dessus.</p>
              <label>Envoyer par<select name="via" defaultValue="both"><option value="both">E-mail et WhatsApp</option><option value="email">E-mail seulement</option><option value="whatsapp">WhatsApp seulement</option></select></label>
              <button className="btn small" type="submit">Envoyer le lien aux contacts cochés</button>
            </form>
          )}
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
            <label>Nom de domaine des e-mails autorisés<input name="domain" defaultValue={client.domain ?? ''} placeholder="entreprise.ci" /></label>
            <label className="wide">Notes internes<input name="notes" defaultValue={client.notes ?? ''} /></label>
            <label className="wide">Message d’accueil sur la page de connexion<input name="welcome" defaultValue={client.welcome ?? ''} maxLength={400} placeholder="Ex. : Bienvenue sur l’espace assistance de votre société." /></label>
            <label>Couleur de l’espace<input name="accent" type="color" defaultValue={client.accent ?? '#318CF7'} /></label>
            <label>Horaires du support affichés<input name="hours" defaultValue={client.hours ?? ''} maxLength={160} placeholder="Lun-Ven 8h-17h · Urgences : 7j/7" /></label>
            <label className="wide">Information utile (urgence, contact, consigne)<input name="help_text" defaultValue={client.help_text ?? ''} maxLength={400} placeholder="Ex. : En cas de coupure totale, appelez le 07 00 00 00 00." /></label>
            <ImageField id={`logo-${client.id}`} name="logo_url" label="Logo (affiché dans l’espace de l’entreprise)" value={client.logo_url ?? ''} folder="infogerance" />
            <button className="btn small" type="submit">Enregistrer</button>
          </form>
          <p className="muted" style={{ fontSize: 12.5 }}>Les collaborateurs se connectent avec leur adresse e-mail sur ce nom de domaine : sans domaine renseigné, seuls les contacts enregistrés peuvent entrer.</p>
          <form action={toggleClient} className="a-card g-box g-mini">
            <input type="hidden" name="id" value={client.id} /><input type="hidden" name="active" value={client.active ? '0' : '1'} />
            <span>{client.archived_at ? 'Entreprise archivée : lien coupé, historique conservé.' : client.active ? 'Désactiver le lien coupe immédiatement l’accès de toute l’entreprise.' : 'Le lien est désactivé : plus personne ne peut se connecter.'}</span>
            <button className="btn small ghost" type="submit">{client.active ? 'Désactiver le lien' : 'Réactiver le lien'}</button>
          </form>
          <section className="a-card g-box" style={{ borderColor: '#F3C1C1' }}>
            <h2 className="h3" style={{ margin: 0 }}>Lien, archivage et suppression</h2>
            <form action={regenerateLink} className="g-form" style={{ marginTop: 10 }}>
              <input type="hidden" name="id" value={client.id} />
              <p className="wide" style={{ margin: 0 }}><b>Générer un nouveau lien.</b> L’ancien lien cesse de fonctionner et les connexions en cours sont coupées. Renvoyez ensuite le nouveau lien.</p>
              <label className="wide" style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><input type="checkbox" name="confirm" style={{ width: 20, height: 20 }} /> Je confirme : l’ancien lien ne doit plus fonctionner</label>
              <button className="btn small ghost" type="submit">Générer un nouveau lien</button>
            </form>
            <form action={archiveClient} className="g-form" style={{ marginTop: 14 }}>
              <input type="hidden" name="id" value={client.id} />{client.archived_at && <input type="hidden" name="restore" value="1" />}
              <p className="wide" style={{ margin: 0 }}><b>{client.archived_at ? 'Restaurer l’entreprise.' : 'Archiver l’entreprise.'}</b> {client.archived_at ? 'Son lien refonctionne avec la même adresse.' : 'Son lien est coupé et elle disparaît de la liste, mais ses tickets et son historique sont conservés. Réversible.'}</p>
              <button className="btn small ghost" type="submit">{client.archived_at ? 'Restaurer' : 'Archiver'}</button>
            </form>
            <form action={deleteClient} className="g-form" style={{ marginTop: 14 }}>
              <input type="hidden" name="id" value={client.id} />
              <p className="wide" style={{ margin: 0 }}><b>Supprimer définitivement.</b> Possible uniquement si l’entreprise n’a aucun ticket ; ses contacts sont effacés. Irréversible.</p>
              <label className="wide">Saisissez « {client.name} » pour confirmer<input name="confirm_name" autoComplete="off" /></label>
              <button className="a-danger" type="submit">Supprimer définitivement</button>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}
