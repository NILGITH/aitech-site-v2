import Link from 'next/link'
import { redirect } from 'next/navigation'
import { can, getAccess } from '@/lib/access'
import { teamSignOut } from '@/app/tasks-actions'
import { isPoste, POSTES, postesLabel } from '@/lib/tasks'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Mon espace', robots: { index: false } }

export default async function Layout({ children }: { children: React.ReactNode }) {
  const a = await getAccess()
  if (!a) redirect('/equipe/login')
  if (!can(a, 'taches')) redirect('/admin')
  const staff = a.permissions.includes('*') || a.permissions.some((p) => p !== 'taches')
  return (
    <div className="admin eq">
      <aside>
        <img src="/images/logo-white.png" alt="Aitech" style={{ height: 48, width: 'auto', alignSelf: 'flex-start', marginBottom: 6 }} />
        <Link href="/admin/profil" className="who"><strong>{a.full_name || a.email}</strong><span>{(a.postes?.length ? postesLabel(a.postes) : isPoste(a.poste) ? POSTES[a.poste] : a.role)} · Mon profil</span></Link>
        <span className="grp">Ma journée</span>
        <Link href="/equipe">Accueil</Link>
        <a href="/equipe#tableau">Tableau de bord</a>
        <a href="/equipe#taches">Mes tâches</a>
        <a href="/equipe#rapport">Rapport du soir</a>
        <a href="/equipe#chiffres">Mes chiffres</a>
        <span className="grp">Outils</span>
        <Link href="/equipe/reseaux">Réseaux sociaux</Link>
        <Link href="/equipe/rapports">Rapports</Link>
        <Link href="/equipe/assistant">Assistant Claude</Link>
        <span className="grp">Repères</span>
        <a href="/equipe#phase">Priorités de la phase</a>
        <a href="/equipe#equipe">Objectifs de l’équipe</a>
        <a href="/equipe#rituels">Rituels</a>
        {staff && <><span className="grp">Direction</span><Link href="/admin">Backoffice</Link>{can(a, 'taches_equipe') && <Link href="/admin/taches">Suivi de l’équipe</Link>}</>}
        <form action={teamSignOut} style={{ marginTop: 'auto' }}><button className="btn small dark" type="submit">Se déconnecter</button></form>
      </aside>
      <main>{children}</main>
    </div>
  )
}
