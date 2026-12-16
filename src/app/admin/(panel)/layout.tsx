import Link from 'next/link'
import { redirect } from 'next/navigation'
import { signOut } from '@/app/actions'
import { can, getAccess, type Perm } from '@/lib/access'
import { TABLES } from '@/lib/tables'
import NavLink from '@/components/admin/NavLink'
import NavGroup from '@/components/admin/NavGroup'
import NavToggle from '@/components/admin/NavToggle'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Backoffice', robots: { index: false } }

type Item = { href: string; label: string; perm?: Perm; primary?: boolean }
type Group = { title: string; color: string; open?: boolean; items: Item[] }

const SITE_KEYS = ['slides', 'services', 'solutions', 'projects', 'team_members', 'posts', 'faqs', 'infra_options', 'infra_suboptions', 'site_settings']

/** Menu regroupé par métier : ce qui demande une action au quotidien d’abord, les réglages en dernier. */
const TOP: Item[] = [{ href: '/admin', label: 'Tableau de bord', primary: true }]
const GROUPS: Group[] = [
  { title: 'Clients et ventes', color: '#5AA9FF', open: true, items: [
    { href: '/admin/devis', label: 'Demandes de devis', perm: 'devis' },
    { href: '/admin/documents', label: 'Devis et proformas', perm: 'devis' },
    { href: '/admin/courriers', label: 'Courriers', perm: 'courriers' },
    { href: '/admin/whatsapp', label: 'Messagerie WhatsApp', perm: 'messagerie' },
    { href: '/admin/commandes', label: 'Commandes boutique', perm: 'boutique' },
    { href: '/admin/inscriptions', label: 'Inscriptions formations', perm: 'formations' },
    { href: '/admin/participants', label: 'Participants événements', perm: 'evenements' },
  ] },
  { title: 'Gestion', color: '#F5C84B', open: true, items: [
    { href: '/admin/compta', label: 'Comptabilité', perm: 'compta' },
    { href: '/admin/recouvrement', label: 'Recouvrement', perm: 'recouvrement' },
    { href: '/admin/abonnements', label: 'Abonnements', perm: 'compta' },
    { href: '/admin/rh', label: 'Ressources humaines', perm: 'rh' },
  ] },
  { title: 'Infogérance', color: '#5EEAD4', open: true, items: [
    { href: '/admin/infogerance', label: 'Tickets clients', perm: 'infogerance', primary: true },
    { href: '/admin/infogerance/clients', label: 'Clients et liens d’accès', perm: 'infogerance_admin' },
    { href: '/admin/infogerance/suivi', label: 'Suivi récurrent', perm: 'infogerance' },
    { href: '/admin/infogerance/options', label: 'Options et sous-options', perm: 'infogerance_admin' },
    { href: '/admin/infogerance/rapports', label: 'Rapports', perm: 'infogerance' },
  ] },
  { title: 'Catalogue', color: '#B58CFF', items: [
    { href: '/admin/contenus/products', label: 'Produits', perm: 'boutique' },
    { href: '/admin/contenus/trainings', label: 'Formations', perm: 'formations' },
    { href: '/admin/contenus/training_modules', label: 'Modules de formation', perm: 'formations' },
    { href: '/admin/contenus/events', label: 'Événements', perm: 'evenements' },
  ] },
  { title: 'Mon travail', color: '#4ADE80', open: true, items: [
    { href: '/equipe', label: 'Mon espace', perm: 'taches', primary: true },
    { href: '/equipe/reseaux', label: 'Réseaux sociaux', perm: 'taches' },
    { href: '/equipe/rapports', label: 'Rapports', perm: 'taches' },
    { href: '/equipe/importer', label: 'Importer des tâches', perm: 'taches' },
    { href: '/equipe/projets', label: 'Projets de développement', perm: 'taches' },
    { href: '/equipe/assistant', label: 'Assistance IA', perm: 'taches' },
  ] },
  { title: 'Pilotage de l’équipe', color: '#FFB84D', items: [
    { href: '/admin/taches', label: 'Suivi de l’équipe', perm: 'taches_equipe', primary: true },
    { href: '/admin/taches/objectifs', label: 'Objectifs et KPI', perm: 'taches_equipe' },
    { href: '/admin/taches/plan', label: 'Plan d’action', perm: 'taches_equipe' },
    { href: '/admin/taches/membres', label: 'Équipe et postes', perm: 'taches_equipe' },
  ] },
  { title: 'Réglages des tâches', color: '#F28B82', items: [
    { href: '/admin/contenus/task_templates', label: 'Modèles de tâches', perm: 'taches_equipe' },
    { href: '/admin/taches/sous-taches', label: 'Sous-tâches (IA)', perm: 'taches_equipe' },
    { href: '/admin/contenus/task_metrics', label: 'Chiffres du rapport du soir', perm: 'taches_equipe' },
    { href: '/admin/contenus/task_phase_priorities', label: 'Priorités par phase', perm: 'taches_equipe' },
    { href: '/admin/contenus/task_indicators', label: 'Indicateurs personnels', perm: 'taches_equipe' },
    { href: '/admin/contenus/task_rituals', label: 'Rituels', perm: 'taches_equipe' },
    { href: '/admin/contenus/task_phases', label: 'Dates des phases', perm: 'taches_equipe' },
  ] },
  { title: 'Site web', color: '#2DD4BF', items: Object.entries(TABLES).filter(([k]) => SITE_KEYS.includes(k)).map(([k, d]) => ({ href: `/admin/contenus/${k}`, label: d.label, perm: 'contenus' as Perm })) },
  { title: 'Paramètres', color: '#9AA1AC', items: [
    { href: '/admin/parametres/utilisateurs', label: 'Utilisateurs', perm: 'utilisateurs' },
    { href: '/admin/parametres/profils', label: 'Profils et autorisations', perm: 'utilisateurs' },
    { href: '/admin/parametres/paiements', label: 'Paiement en ligne', perm: 'parametres' },
    { href: '/admin/parametres/echeances', label: 'Paiement en plusieurs fois', perm: 'parametres' },
    { href: '/admin/parametres/notifications', label: 'Notifications', perm: 'parametres' },
    { href: '/admin/parametres/cachet', label: 'Cachet des documents', perm: 'parametres' },
    { href: '/admin/parametres/assistant', label: 'Assistance IA (clés)', perm: 'parametres' },
    { href: '/admin/parametres/cles', label: 'Clés et sécurité', perm: 'parametres' },
  ] },
]

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const a = await getAccess()
  if (!a) redirect('/admin/login?refus=1')
  return (
    <div className="admin">
      <aside>
        <img src="/images/logo-white.png" alt="Aitech" style={{ height: 48, width: 'auto', alignSelf: 'flex-start', marginBottom: 6 }} />
        <Link href="/admin/profil" className="who"><strong>{a.full_name || a.email}</strong><span>{a.role} · Mon profil</span></Link>
        {TOP.map((it) => <NavLink key={it.href} href={it.href} primary={it.primary}>{it.label}</NavLink>)}
        {GROUPS.map((g) => {
          const items = g.items.filter((it) => !it.perm || can(a, it.perm))
          if (items.length === 0) return null
          return (
            <NavGroup key={g.title} title={g.title} color={g.color} hrefs={items.map((i) => i.href)} count={items.length} exclusive>
              {items.map((it) => <NavLink key={it.href} href={it.href} primary={it.primary}>{it.label}</NavLink>)}
            </NavGroup>
          )
        })}
        <form action={signOut} style={{ marginTop: 'auto' }}><button className="btn small dark" type="submit">Se déconnecter</button></form>
      </aside>
      <main><NavToggle />{children}</main>
    </div>
  )
}
