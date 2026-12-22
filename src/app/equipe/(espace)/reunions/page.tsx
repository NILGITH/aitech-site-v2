import { sessionClient } from '@/lib/supabase'
import Digest, { type DigestRow } from '@/components/Digest'
export const dynamic = 'force-dynamic'
export const metadata = { title: 'Préparation de vos réunions' }

export default async function Page() {
  const db = (await sessionClient())!
  const { data } = await db.from('meeting_preps').select('id, day, title, body, created_at').order('day', { ascending: false }).limit(30)
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="a-head"><div><h1 className="h2">Préparation de vos réunions</h1>
        <p>Chaque matin de semaine : pour chaque réunion de votre journée, les participants, l’ordre du jour, le contexte et ce qu’il faut préparer. Visible par vous seul.</p></div></div>
      <Digest rows={(data ?? []) as DigestRow[]} empty="Aucune préparation pour le moment : celle du prochain jour ouvré s’affichera ici." />
    </div>
  )
}
