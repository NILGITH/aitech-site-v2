import { getAccess, MODULES, MODULE_INFO } from '@/lib/access'
import { redirect } from 'next/navigation'
import { isPoste, POSTES } from '@/lib/tasks'
import ProfileForm from './ProfileForm'

export default async function Profile({ searchParams }: { searchParams: Promise<{ reinit?: string }> }) {
  const a = await getAccess()
  if (!a) redirect('/admin/login')
  const { reinit } = await searchParams
  const all = a.permissions.includes('*')
  const postes = (a.postes?.length ? a.postes : a.poste ? [a.poste] : []).filter(isPoste)
  const mine = MODULES.filter((m) => all || a.permissions.includes(m.key))
  const others = MODULES.filter((m) => !mine.includes(m))
  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="a-head"><div><h1 className="h2">Mon profil</h1><p>{a.full_name || a.email} · profil <strong>{a.role}</strong>{postes.length ? ` · ${postes.map((p) => POSTES[p]).join(', ')}` : ''}</p></div></div>
      {reinit && <p className="notice">Vous êtes connecté par le lien de réinitialisation : choisissez maintenant votre nouveau mot de passe.</p>}
      <ProfileForm name={a.full_name ?? ''} email={a.email} reinit={!!reinit} />
      <section className="me-card">
        <h2>Mes droits{all ? ' : accès complet' : ` (${mine.length} module${mine.length > 1 ? 's' : ''})`}</h2>
        <p className="muted" style={{ margin: 0 }}>Ce que vous pouvez faire dépend de votre profil. Pour obtenir un droit supplémentaire, demandez-le à la direction (Paramètres › Utilisateurs).</p>
        <div className="me-rights">
          {mine.map((m) => (
            <details key={m.key}><summary>{m.label}</summary><ul>{MODULE_INFO[m.key].can.map((c) => <li key={c}>{c}</li>)}</ul></details>
          ))}
        </div>
        {others.length > 0 && <details className="me-off"><summary>Modules non accordés ({others.length})</summary><ul>{others.map((m) => <li key={m.key}>{m.label}</li>)}</ul></details>}
      </section>
    </div>
  )
}
