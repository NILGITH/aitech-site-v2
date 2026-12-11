import { sessionClient } from '@/lib/supabase'
import { requireInfra } from '@/lib/infra-admin'
import CopyText from '@/components/infra/CopyText'
import ImageField from '@/components/ImageField'
import { addContact, saveClient, toggleClient, toggleContact } from '@/app/infra-admin-actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Clients et liens d’accès' }

type Client = { id: string; name: string; slug: string; domain: string | null; logo_url: string | null; notes: string | null; active: boolean }
type Contact = { id: string; client_id: string; name: string; phone: string | null; email: string | null; active: boolean }

export default async function Clients({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireInfra()
  const { ok, err } = await searchParams
  const db = (await sessionClient())!
  const [{ data: cl }, { data: ct }, { data: tk }] = await Promise.all([
    db.from('infra_clients').select('id, name, slug, domain, logo_url, notes, active').order('name'),
    db.from('infra_contacts').select('id, client_id, name, phone, email, active').order('name'),
    db.from('infra_tickets').select('client_id, status').not('client_id', 'is', null),
  ])
  const clients = (cl ?? []) as Client[]
  const contacts = (ct ?? []) as Contact[]
  const open = new Map<string, number>()
  for (const t of tk ?? []) if (t.status !== 'cloture' && t.status !== 'resolu' && t.client_id) open.set(t.client_id, (open.get(t.client_id) ?? 0) + 1)
  return (
    <div className="stack">
      <div className="a-head"><div><h1 className="h2">Clients et liens d’accès</h1><p>Chaque entreprise a son lien unique, construit sur son nom de domaine. Seuls les contacts enregistrés ici peuvent se connecter, avec un code envoyé par WhatsApp ou e-mail. Les particuliers utilisent le lien général <code>/assistance</code> avec leur numéro WhatsApp.</p></div></div>
      {ok && <p className="g-ok" role="status">{ok}</p>}
      {err && <p className="g-err" role="alert">{err}</p>}
      <details className="a-card g-box" open={clients.length === 0}><summary>Nouvelle entreprise</summary>
        <form action={saveClient} className="g-form" style={{ marginTop: 12 }}>
          <label>Entreprise *<input name="name" required /></label>
          <label>Nom de domaine<input name="domain" placeholder="entreprise.ci" /></label>
          <label>Nom du lien (facultatif)<input name="slug" placeholder="déduit du domaine" /></label>
          <label className="wide">Notes internes<input name="notes" /></label>
          <ImageField id="new-logo" name="logo_url" label="Logo de l’entreprise (affiché après connexion)" value="" folder="infogerance" />
          <button className="btn small" type="submit">Créer et générer le lien</button>
        </form>
      </details>
      {clients.map((c) => {
        const mine = contacts.filter((x) => x.client_id === c.id)
        return (
          <div key={c.id} className="a-card g-box" style={{ opacity: c.active ? 1 : 0.6 }}>
            <div className="a-head" style={{ alignItems: 'center' }}>
              <div><h2 className="h3" style={{ fontSize: 18 }}>{c.name} {!c.active && <span className="g-late">Lien désactivé</span>}</h2>
                <CopyText path={`/assistance/${c.slug}`} />
                <span className="a-sub">{c.domain ?? 'Sans domaine'} · {open.get(c.id) ?? 0} ticket(s) en cours</span></div>
              <form action={toggleClient}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="active" value={c.active ? '0' : '1'} /><button className="btn small ghost" type="submit">{c.active ? 'Désactiver le lien' : 'Réactiver'}</button></form>
            </div>
            <table className="a-table" style={{ marginTop: 10 }}>
              <thead><tr><th>Contact autorisé</th><th>WhatsApp</th><th>E-mail</th><th></th></tr></thead>
              <tbody>
                {mine.length === 0 && <tr><td colSpan={4} className="muted">Aucun contact : personne ne peut encore se connecter.</td></tr>}
                {mine.map((x) => (
                  <tr key={x.id} style={{ opacity: x.active ? 1 : 0.5 }}>
                    <td>{x.name}</td><td>{x.phone ?? '—'}</td><td>{x.email ?? '—'}</td>
                    <td><form action={toggleContact}><input type="hidden" name="id" value={x.id} /><input type="hidden" name="active" value={x.active ? '0' : '1'} /><button className="a-copy" type="submit">{x.active ? 'Retirer l’accès' : 'Rétablir'}</button></form></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <form action={addContact} className="g-form" style={{ marginTop: 10 }}>
              <input type="hidden" name="client_id" value={c.id} />
              <label>Nom *<input name="name" required /></label>
              <label>Numéro WhatsApp<input name="phone" type="tel" /></label>
              <label>E-mail<input name="email" type="email" /></label>
              <button className="btn small" type="submit">Ajouter ce contact</button>
            </form>
            <details className="g-sec" style={{ marginTop: 10 }}><summary>Modifier l’entreprise</summary>
              <form action={saveClient} className="g-form">
                <input type="hidden" name="id" value={c.id} />
                <label>Entreprise *<input name="name" defaultValue={c.name} required /></label>
                <label>Nom de domaine<input name="domain" defaultValue={c.domain ?? ''} /></label>
                <label>Nom du lien<input name="slug" defaultValue={c.slug} /></label>
                <label className="wide">Notes internes<input name="notes" defaultValue={c.notes ?? ''} /></label>
                <ImageField id={`logo-${c.id}`} name="logo_url" label="Logo" value={c.logo_url ?? ''} folder="infogerance" />
                <button className="btn small" type="submit">Enregistrer</button>
              </form>
              <p className="muted" style={{ fontSize: 12.5 }}>Changer le nom du lien invalide l’ancien : prévenez l’entreprise.</p>
            </details>
          </div>
        )
      })}
    </div>
  )
}
