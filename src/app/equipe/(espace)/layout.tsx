import Link from 'next/link'
import { redirect } from 'next/navigation'
import { can, getAccess } from '@/lib/access'
import { teamSignOut } from '@/app/tasks-actions'
import NavLink from '@/components/admin/NavLink'
import NavGroup from '@/components/admin/NavGroup'
import NavToggle from '@/components/admin/NavToggle'
import ChatWidget from '@/components/ChatWidget'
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
        <NavLink href="/equipe" primary>Accueil</NavLink>
        <NavGroup title="Ma journée" color="#4ADE80" hrefs={['/equipe/assistant', '/equipe/courriers', '/equipe/reunions']} exclusive>
          <a href="/equipe#tableau">Tableau de bord</a>
          <a href="/equipe#taches">Mes tâches</a>
          <a href="/equipe#importer">Importer des tâches</a>
          <a href="/equipe#rapport">Rapport du soir</a>
          <a href="/equipe#chiffres">Mes chiffres</a>
          <Link href="/equipe/reunions">Préparation de vos réunions</Link>
          <Link href="/equipe/assistant">Assistance IA</Link>
          {(can(a, 'courriers') || can(a, 'courriers_valider')) && <Link href="/equipe/courriers">Courriers</Link>}
        </NavGroup>
        <NavGroup title="Communication et outils" color="#5AA9FF" hrefs={['/equipe/reseaux', '/equipe/rapports', '/equipe/projets', '/equipe/importer']} exclusive>
          <NavLink href="/equipe/reseaux">Réseaux sociaux</NavLink>
          <NavLink href="/equipe/rapports">Rapports</NavLink>
          <NavLink href="/equipe/importer">Importer des tâches</NavLink>
          <NavLink href="/equipe/projets">Projets de développement</NavLink>
        </NavGroup>
        <NavGroup title="Repères" color="#FFB84D" hrefs={[]} exclusive>
          <a href="/equipe#phase">Priorités de la phase</a>
          <a href="/equipe#equipe">Objectifs de l’équipe</a>
          <a href="/equipe#rituels">Rituels</a>
        </NavGroup>
        {staff && (
          <NavGroup title="Direction" color="#F28B82" hrefs={['/admin']} exclusive>
            <Link href="/admin">Backoffice</Link>
            {can(a, 'taches_equipe') && <Link href="/admin/taches">Suivi de l’équipe</Link>}
          </NavGroup>
        )}
        <form action={teamSignOut} style={{ marginTop: 'auto' }}><button className="btn small dark" type="submit">Se déconnecter</button></form>
      </aside>
      <main><NavToggle />{children}</main>
      <ChatWidget meId={a.user_id} />
    </div>
  )
}
