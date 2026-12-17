import { requirePerm } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { CATALOG, expand, leaves } from '@/lib/perms'
import { isPoste, POSTES } from '@/lib/tasks'
import { RoleForm } from './RoleForm'

type Role = { id: string; name: string; description: string | null; permissions: string[]; is_system: boolean; poste: string | null }

export default async function Roles() {
  await requirePerm('utilisateurs.profils')
  const db = (await sessionClient())!
  const [{ data: roles }, { data: staff }] = await Promise.all([
    db.from('roles').select('*').order('created_at'),
    db.from('admins').select('role_id'),
  ])
  const list = (roles ?? []) as Role[]
  const count = (id: string) => (staff ?? []).filter((s) => s.role_id === id).length
  const posteRoles = list.filter((r) => r.poste)
  const cell = (r: Role, mk: string) => {
    const m = CATALOG.find((x) => x.key === mk)!
    const ls = leaves(m); const e = expand(r.permissions)
    const c = ls.filter((l) => e.has(l)).length
    return c === 0 ? '' : c === ls.length ? '●' : '◐'
  }
  return (
    <div className="stack" style={{ gap: 28 }}>
      <h1 className="h2">Profils et autorisations</h1>
      <p className="muted" style={{ maxWidth: 760 }}>Les droits se règlent à trois niveaux : module, menu, puis action (voir, créer, modifier, envoyer, supprimer). Une personne reçoit les droits de son profil, plus ceux du ou des postes qu’elle occupe. Le tableau de bord et « Mon profil » sont accessibles à tous. Les droits sont aussi contrôlés par la base de données.</p>
      <section className="me-card" style={{ overflowX: 'auto' }}>
        <h2>Droits par poste</h2>
        <table className="table" style={{ minWidth: 640 }}>
          <thead><tr><th>Poste</th>{CATALOG.map((m) => <th key={m.key} title={m.label} style={{ fontSize: 12 }}>{m.label.split(' ')[0]}</th>)}</tr></thead>
          <tbody>
            {posteRoles.map((r) => <tr key={r.id}><td>{r.poste && isPoste(r.poste) ? POSTES[r.poste] : r.name}</td>{CATALOG.map((m) => <td key={m.key} style={{ textAlign: 'center' }}>{r.permissions.includes('*') ? '●' : cell(r, m.key)}</td>)}</tr>)}
          </tbody>
        </table>
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>● tout le module · ◐ une partie (menus ou actions) · vide : aucun accès</p>
      </section>
      <div className="roles">
        {list.map((r) => <RoleForm key={r.id} role={r} members={count(r.id)} posteLabel={r.poste && isPoste(r.poste) ? POSTES[r.poste] : undefined} />)}
        <RoleForm members={0} />
      </div>
    </div>
  )
}
