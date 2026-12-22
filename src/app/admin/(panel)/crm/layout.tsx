import { redirect } from 'next/navigation'
import { can, getAccess } from '@/lib/access'
import CrmNav from './CrmNav'

export default async function CrmLayout({ children }: { children: React.ReactNode }) {
  const a = await getAccess()
  if (!a) redirect('/admin/login')
  if (!can(a, 'commercial')) redirect('/admin?refus=commercial')
  const tabs = [
    { href: '/admin/crm', label: 'Espace commercial', ok: can(a, 'commercial.pipeline.voir') },
    { href: '/admin/crm/suivi', label: 'Suivi des pistes', ok: can(a, 'commercial.pipeline.voir') },
    { href: '/admin/crm/prospection', label: 'Prospection réseaux sociaux', ok: can(a, 'commercial.prospection.voir') },
    { href: '/admin/crm/brief', label: 'Brief commercial', ok: can(a, 'commercial.pipeline.voir') },
    { href: '/admin/crm/agenda', label: 'Agenda Tech/Digital/Startup', ok: can(a, 'commercial.pipeline.voir') },
    { href: '/admin/crm/mails', label: 'E-mails de prospection', ok: can(a, 'commercial.mails.voir') },
    { href: '/admin/crm/veille', label: 'Veille concurrentielle', ok: can(a, 'commercial.veille.voir') },
  ].filter((t) => t.ok)
  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="a-head"><div><h1 className="h2">CRM AITECH</h1>
        <p>Des pistes trouvées jusqu’au devis : suggestions à valider, relances, e-mails de prospection et veille sur les concurrents d’AITECH.</p></div></div>
      <CrmNav tabs={tabs} />
      {children}
    </div>
  )
}
