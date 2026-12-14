import { sessionClient } from '@/lib/supabase'
import { ImportFile, MailPanel } from './Panels'

export const dynamic = 'force-dynamic'
export const maxDuration = 60
export const metadata = { title: 'Importer des tâches' }

import { msConfigured } from '@/lib/ms'

export default async function Importer({ searchParams }: { searchParams: Promise<{ ms?: string }> }) {
  const { ms } = await searchParams
  const db = (await sessionClient())!
  const { data: acc } = await db.from('mail_accounts').select('email, host, provider, last_sync').maybeSingle()
  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="a-head"><div><h1 className="h2">Importer et générer des tâches</h1><p>Ajoutez vos tâches depuis un fichier Excel ou depuis vos e-mails. Pour un projet de développement avec cahier des charges, utilisez « Projets de développement ». Sur chaque tâche, le bouton « Détailler avec l’IA » écrit les actions à faire.</p></div></div>
      <ImportFile />
      <MailPanel account={acc ?? null} msReady={msConfigured()} msStatus={ms} />
    </div>
  )
}
