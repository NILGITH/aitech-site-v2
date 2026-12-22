import { redirect } from 'next/navigation'
import { can, getAccess } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import Digest, { type DigestRow } from '@/components/Digest'
export const dynamic = 'force-dynamic'
export const metadata = { title: 'CRM : Agenda Tech/Digital/Startup Abidjan' }

export default async function Page() {
  const a = await getAccess()
  if (!a) redirect('/admin/login')
  if (!can(a, 'commercial.pipeline.voir')) redirect('/admin/crm')
  const db = (await sessionClient())!
  const { data } = await db.from('crm_digests').select('id, day, title, body, created_at').eq('kind', 'agenda_evenements').order('day', { ascending: false }).limit(30)
  return (
    <div className="stack" style={{ gap: 14 }}>
      <p className="a-sub" style={{ whiteSpace: 'normal' }}>Chaque matin, les événements tech, fintech, digital, startups et IA à venir à Abidjan, semaine par semaine, avec l’intérêt d’y aller. Ils ne sont plus envoyés par e-mail.</p>
      <Digest rows={(data ?? []) as DigestRow[]} empty="Aucune synthèse pour le moment : la prochaine mise à jour automatique l’affichera ici." />
    </div>
  )
}
