import { redirect } from 'next/navigation'
import { can, getAccess } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import Digest, { type DigestRow } from '@/components/Digest'
export const dynamic = 'force-dynamic'
export const metadata = { title: 'CRM : Brief commercial AITECH' }

export default async function Page() {
  const a = await getAccess()
  if (!a) redirect('/admin/login')
  if (!can(a, 'commercial.pipeline.voir')) redirect('/admin/crm')
  const db = (await sessionClient())!
  const { data } = await db.from('crm_digests').select('id, day, title, body, created_at').eq('kind', 'brief_commercial').order('day', { ascending: false }).limit(30)
  return (
    <div className="stack" style={{ gap: 14 }}>
      <p className="a-sub" style={{ whiteSpace: 'normal' }}>Chaque matin de semaine : priorités du jour, rendez-vous, relances, réponses à traiter et chiffres du pipeline. Il n’est plus envoyé par e-mail.</p>
      <Digest rows={(data ?? []) as DigestRow[]} empty="Aucun brief pour le moment : le prochain brief du matin s’affichera ici." />
    </div>
  )
}
