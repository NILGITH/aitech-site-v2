import Link from 'next/link'
import { sessionClient } from '@/lib/supabase'
import { requireInfra } from '@/lib/infra-admin'
import ImageField from '@/components/ImageField'
import { saveClient } from '@/app/infra-admin-actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Clients et liens d’accès' }

type Client = { id: string; name: string; slug: string; domain: string | null; logo_url: string | null; active: boolean; archived_at: string | null }

export default async function Clients({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireInfra()
  const { ok, err } = await searchParams
  const db = (await sessionClient())!
  const [{ data: cl }, { data: ct }, { data: tk }] = await Promise.all([
    db.from('infra_clients').select('id, name, slug, domain, logo_url, active, archived_at').order('name'),
    db.from('infra_contacts').select('client_id').eq('active', true),
    db.from('infra_tickets').select('client_id, status').not('client_id', 'is', null),
  ])
  const all = (cl ?? []) as Client[]
  const clients = all.filter((c) => !c.archived_at)
  const archived = all.filter((c) => c.archived_at)
  const nContacts = new Map<string, number>(), nOpen = new Map<string, number>()
  for (const c of ct ?? []) nContacts.set(c.client_id, (nContacts.get(c.client_id) ?? 0) + 1)
  for (const t of tk ?? []) if (t.client_id && !['resolu', 'cloture'].includes(t.status)) nOpen.set(t.client_id, (nOpen.get(t.client_id) ?? 0) + 1)
  return (
    <div className="stack">
      <div className="a-head"><div><h1 className="h2">Clients et liens d’accès</h1><p>Chaque entreprise cliente a son propre espace et son lien spécifique, inaccessible aux autres. On s’y connecte uniquement avec une adresse e-mail du nom de domaine de l’entreprise, avec un code envoyé par e-mail. Les particuliers utilisent le lien général <code>/assistance</code>.</p></div></div>
      {ok && <p className="g-ok" role="status">{ok}</p>}
      {err && <p className="g-err" role="alert">{err}</p>}
      <details className="a-card g-box" open={clients.length === 0}><summary>Nouvelle entreprise</summary>
        <form action={saveClient} className="g-form" style={{ marginTop: 12 }}>
          <label>Entreprise *<input name="name" required /></label>
          <label>Nom de domaine<input name="domain" placeholder="entreprise.ci" /></label>
          <label className="wide">Notes internes<input name="notes" /></label>
          <ImageField id="new-logo" name="logo_url" label="Logo de l’entreprise (affiché après connexion)" value="" folder="infogerance" />
          <button className="btn small" type="submit">Créer l’entreprise et son lien</button>
        </form>
      </details>
      <div className="ent-grid">
        {clients.length === 0 && <p className="muted">Aucune entreprise pour le moment.</p>}
        {clients.map((c) => (
          <Link key={c.id} href={`/admin/infogerance/clients/${c.id}`} className="ent-tile" style={{ opacity: c.active ? 1 : 0.6 }}>
            <span className="ent-logo sm">{c.logo_url ? <img src={c.logo_url} alt="" /> : <span>{c.name.slice(0, 2).toUpperCase()}</span>}</span>
            <strong>{c.name}</strong>
            <small>{c.domain ?? 'Sans domaine'}{!c.active ? ' · lien désactivé' : ''}</small>
            <small>{nContacts.get(c.id) ?? 0} contact(s) · {nOpen.get(c.id) ?? 0} ticket(s) en cours</small>
          </Link>
        ))}
      </div>
      {archived.length > 0 && (
        <details className="a-card g-box"><summary>Entreprises archivées ({archived.length})</summary>
          <div className="ent-grid" style={{ marginTop: 12 }}>
            {archived.map((c) => (
              <Link key={c.id} href={`/admin/infogerance/clients/${c.id}`} className="ent-tile" style={{ opacity: 0.7 }}>
                <span className="ent-logo sm">{c.logo_url ? <img src={c.logo_url} alt="" /> : <span>{c.name.slice(0, 2).toUpperCase()}</span>}</span>
                <strong>{c.name}</strong><small>Archivée · lien coupé</small>
              </Link>
            ))}
          </div>
        </details>
      )}
    </div>
  )
}
