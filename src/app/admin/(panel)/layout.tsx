import Link from 'next/link'
import { redirect } from 'next/navigation'
import { signOut } from '@/app/staff-actions'
import { can, getAccess, type Perm } from '@/lib/access'
import { TABLES } from '@/lib/tables'
import NavLink from '@/components/admin/NavLink'
import NavGroup from '@/components/admin/NavGroup'
import NavToggle from '@/components/admin/NavToggle'
import ChatWidget from '@/components/ChatWidget'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Backoffice', robots: { index: false } }

type Item = { href: string; label: string; perm?: Perm; primary?: boolean }
type Group = { title: string; color: string; open?: boolean; items: Item[] }

const SITE_KEYS = ['slides', 'services', 'solutions', 'projects', 'team_members', 'posts', 'faqs', 'infra_options', 'infra_suboptions', 'site_settings']

/** Menu regroupé par métier : ce qui demande une action au quotidien d’abord, les réglages en dernier. */
const TOP: Item[] = [{ href: '/admin', label: 'Tableau de bord', primary: true }]
const GROUPS: Group[] = [
  { title: 'CRM', color: '#34D399', open: true, items: [
    { href: '/admin/crm', label: 'Espace commercial', perm: 'commercial.pipeline' },
    { href: '/admin/crm/suivi', label: 'Suivi des pistes', perm: 'commercial.pipeline' },
    { href: '/admin/crm/prospection', label: 'Prospection réseaux sociaux', perm: 'commercial.prospection' },
    { href: '/admin/crm/mails', label: 'E-mails de prospection', perm: 'commercial.mails' },
    { href: '/admin/crm/veille', label: 'Veille concurrentielle', perm: 'commercial.veille' },
  ] },
  { title: 'Clients et ventes', color: '#5AA9FF', open: true, items: [
    { href: '/admin/devis', label: 'Demandes de devis', perm: 'devis.demandes' },
    { href: '/admin/documents', label: 'Devis et proformas', perm: 'devis.documents' },
    { href: '/admin/courriers', label: 'Courriers', perm: 'courriers' },
    { href: '/admin/whatsapp', label: 'Messagerie WhatsApp', perm: 'messagerie.whatsapp' },
    { href: '/admin/commandes', label: 'Commandes boutique', perm: 'boutique.commandes' },
    { href: '/admin/inscriptions', label: 'Inscriptions formations', perm: 'formations.inscriptions' },
    { href: '/admin/participants', label: 'Participants événements', perm: 'evenements.participants' },
  ] },
  { title: 'Gestion', color: '#F5C84B', open: true, items: [
    { href: '/admin/compta', label: 'Comptabilité', perm: 'compta.compta' },
    { href: '/admin/recouvrement', label: 'Recouvrement', perm: 'recouvrement.impayes' },
    { href: '/admin/abonnements', label: 'Abonnements', perm: 'compta.abonnements' },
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
    { href: '/admin/contenus/products', label: 'Produits', perm: 'boutique.produits' },
    { href: '/admin/contenus/trainings', label: 'Formations', perm: 'formations.catalogue' },
    { href: '/admin/contenus/training_modules', label: 'Modules de formation', perm: 'formations.catalogue' },
    { href: '/admin/contenus/events', label: 'Événements', perm: 'evenements.catalogue' },
  ] },
  { title: 'Communication', color: '#F472B6', open: false, items: [
    { href: '/admin/communication', label: 'Tableau de bord', perm: 'communication.tableau' },
    { href: '/admin/communication/entreprises', label: 'Entreprises et réseaux', perm: 'communication.entreprises' },
    { href: '/admin/communication/publications', label: 'Publications', perm: 'communication.publications' },
    { href: '/admin/communication/calendrier', label: 'Calendrier éditorial', perm: 'communication.calendrier' },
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
    { href: '/admin/taches', label: 'Suivi de l’équipe', perm: 'taches_equipe.suivi', primary: true },
    { href: '/admin/taches/objectifs', label: 'Objectifs et KPI', perm: 'taches_equipe.objectifs' },
    { href: '/admin/taches/plan', label: 'Plan d’action', perm: 'taches_equipe.plan' },
    { href: '/admin/taches/membres', label: 'Équipe et postes', perm: 'taches_equipe.membres' },
  ] },
  { title: 'Réglages des tâches', color: '#F28B82', items: [
    { href: '/admin/contenus/task_templates', label: 'Modèles de tâches', perm: 'taches_equipe.reglages' },
    { href: '/admin/taches/sous-taches', label: 'Sous-tâches (IA)', perm: 'taches_equipe.reglages' },
    { href: '/admin/contenus/task_metrics', label: 'Chiffres du rapport du soir', perm: 'taches_equipe.reglages' },
    { href: '/admin/contenus/task_phase_priorities', label: 'Priorités par phase', perm: 'taches_equipe.reglages' },
    { href: '/admin/contenus/task_indicators', label: 'Indicateurs personnels', perm: 'taches_equipe.reglages' },
    { href: '/admin/contenus/task_rituals', label: 'Rituels', perm: 'taches_equipe.reglages' },
    { href: '/admin/contenus/task_phases', label: 'Dates des phases', perm: 'taches_equipe.reglages' },
  ] },
  { title: 'Site web', color: '#2DD4BF', items: Object.entries(TABLES).filter(([k]) => SITE_KEYS.includes(k)).map(([k, d]) => ({ href: `/admin/contenus/${k}`, label: d.label, perm: 'contenus.site' as Perm })) },
  { title: 'Paramètres', color: '#9AA1AC', items: [
    { href: '/admin/parametres/utilisateurs', label: 'Utilisateurs', perm: 'utilisateurs.personnes' },
    { href: '/admin/parametres/profils', label: 'Profils et autorisations', perm: 'utilisateurs.profils' },
    { href: '/admin/parametres/paiements', label: 'Paiement en ligne', perm: 'parametres.paiements' },
    { href: '/admin/parametres/echeances', label: 'Paiement en plusieurs fois', perm: 'parametres.echeances' },
    { href: '/admin/parametres/calendrier', label: 'Calendrier de travail', perm: 'parametres.calendrier' },
    { href: '/admin/parametres/notifications', label: 'Notifications', perm: 'parametres.notifications' },
    { href: '/admin/parametres/cachet', label: 'Cachet des documents', perm: 'parametres.cachet' },
    { href: '/admin/parametres/assistant', label: 'Assistance IA (clés)', perm: 'parametres.assistant' },
    { href: '/admin/parametres/cles', label: 'Clés et sécurité', perm: 'parametres.cles' },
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
      <ChatWidget meId={a.user_id} />
    </div>
  )
}
