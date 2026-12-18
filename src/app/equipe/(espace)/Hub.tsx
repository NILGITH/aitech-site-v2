'use client'
import Link from 'next/link'
import { useState } from 'react'
import { AiDocPanel, ImportFile, MailPanel } from './importer/Panels'

type Acc = { email: string; host: string; provider: string; last_sync: string | null } | null
const TABS = [
  { id: 'excel', label: 'Fichier Excel ou CSV' },
  { id: 'ia', label: 'Document ou e-mail → IA' },
  { id: 'mail', label: 'Ma boîte Outlook / e-mail' },
] as const

/** Import et génération de tâches, directement sur l'accueil de l'espace personnel. */
export default function Hub({ account, msReady, msStatus }: { account: Acc; msReady: boolean; msStatus?: string }) {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>(msStatus ? 'mail' : 'excel')
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="row" role="tablist" aria-label="Ajouter des tâches" style={{ gap: 8, flexWrap: 'wrap' }}>
        {TABS.map((t) => <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`btn small${tab === t.id ? '' : ' dark'}`} onClick={() => setTab(t.id)}>{t.label}</button>)}
        <Link className="btn small dark" href="/equipe/projets">Projets de développement (cahier des charges)</Link>
      </div>
      {tab === 'excel' && <ImportFile />}
      {tab === 'ia' && <AiDocPanel />}
      {tab === 'mail' && <MailPanel account={account} msReady={msReady} msStatus={msStatus} />}
    </div>
  )
}
