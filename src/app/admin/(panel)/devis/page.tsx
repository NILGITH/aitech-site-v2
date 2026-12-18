import { Suspense } from 'react'
import { requirePerm } from '@/lib/access'
import Link from 'next/link'
import { setQuoteStatus } from '@/app/admin-actions'
import { createQuoteFromRequest } from '@/app/devis-actions'
import { sessionClient } from '@/lib/supabase'
import EyeLink from '@/components/admin/EyeLink'
import StatusSelect, { type StatusOption } from '@/components/admin/StatusSelect'
import ListToolbar from '@/components/admin/ListToolbar'
import Contact from '@/components/admin/Contact'
import NoteField from '@/components/admin/NoteField'
import { STATUS_LABEL, type QuoteStatus } from '@/lib/quotes'
import { day, filterRows, time } from '@/lib/adminList'

const OPTS: StatusOption[] = [
  { value: 'new', label: 'Nouvelle', tone: 'warn' }, { value: 'in_progress', label: 'En cours', tone: 'info' }, { value: 'done', label: 'Traitée', tone: 'ok' }, { value: 'archived', label: 'Archivée', tone: 'off' },
]

const finished = (s: string) => s === 'done' || s === 'archived'

export default async function Quotes({ searchParams }: { searchParams: Promise<{ statut?: string; q?: string }> }) {
  await requirePerm('devis.demandes.voir')
  const { statut, q } = await searchParams
  const db = (await sessionClient())!
  const { data } = await db.from('quote_requests').select('*').order('created_at', { ascending: false }).limit(500)
  const { data: docs } = await db.from('quotes').select('id, request_id, kind, number, status, archived').not('request_id', 'is', null).order('created_at')
  const byReq = new Map<string, { id: string; kind: string; number: string; status: string; archived: boolean }[]>()
  for (const d of docs ?? []) byReq.set(d.request_id, [...(byReq.get(d.request_id) ?? []), d])
  const { shown, counts } = filterRows(data ?? [], OPTS, statut, q, (r) => [r.name, r.company, r.email, r.phone, r.subject, r.message])
  return (
    <div className="stack">
      <div className="a-head"><div><h1 className="h2">Demandes de devis</h1><p>Cliquez sur une demande pour lire le message complet, puis sur « Créer le devis » pour préparer l’offre et la proforma. Statut et note interne sont enregistrés aussitôt.</p></div><Link className="btn small" href="/admin/documents">Tous les devis et proformas</Link></div>
      <Suspense><ListToolbar statuses={counts} placeholder="Rechercher un nom, une entreprise, un sujet…" /></Suspense>
      <div className="a-card"><div className="scroll">
        <table className="a-table">
          <thead><tr><th>Reçue le</th><th>Contact</th><th>Demande</th><th>Devis</th><th>Note interne</th><th>Statut</th></tr></thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} style={{ verticalAlign: 'top' }}>
                <td className="nowrap">{day(r.created_at)}<span className="a-sub">{time(r.created_at)}</span></td>
                <td><Contact name={r.name} company={r.company} email={r.email} phone={r.phone} /><span className="a-sub">{r.client_type === 'particulier' ? 'Particulier' : r.client_type === 'entreprise' ? 'Entreprise' : ''}</span></td>
                <td style={{ minWidth: 260 }}>
                  <details className="a-msg">
                    <summary><strong>{r.subject || 'Demande de devis'}</strong><span>{r.message}</span></summary>
                    <p>{r.message}</p>
                    {r.prestations?.length > 0 && <p className="a-sub">Prestations demandées : {r.prestations.join(', ')}</p>}
                    {r.challenge && <p className="a-sub">Défi choisi au sondage : {r.challenge}</p>}
                  </details>
                </td>
                <td style={{ minWidth: 170 }}>
                  {(byReq.get(r.id) ?? []).map((d) => (
                    <p key={d.id} style={{ margin: '0 0 6px' }}>
                      {finished(r.status) ? <>{d.number}<EyeLink href={`/admin/apercu/${d.id}`} /></> : <Link href={`/admin/documents/${d.id}`}>{d.number}</Link>}
                      <span className="a-sub">{d.kind === 'devis' ? 'Devis' : 'Proforma'} · {d.archived ? 'archivé' : STATUS_LABEL[d.status as QuoteStatus] ?? d.status}</span>
                    </p>
                  ))}
                  {!finished(r.status) && !byReq.get(r.id)?.some((d) => d.kind === 'devis') && <form action={createQuoteFromRequest}><input type="hidden" name="id" value={r.id} /><button className="btn small" type="submit">Créer le devis</button></form>}
                </td>
                <td style={{ minWidth: 180 }}><NoteField id={r.id} value={r.admin_notes ?? ''} action={setQuoteStatus} /></td>
                <td><StatusSelect action={setQuoteStatus} id={r.id} value={r.status} options={r.status === 'done' ? OPTS.filter((o) => o.value === 'done' || o.value === 'archived') : r.status === 'archived' ? OPTS.filter((o) => o.value === 'archived') : OPTS.filter((o) => o.value !== 'archived')} label={`Statut de la demande de ${r.name}`} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="a-empty">{(data ?? []).length ? 'Aucune demande ne correspond à ces filtres.' : 'Aucune demande pour le moment. Les demandes envoyées depuis la page Contact apparaîtront ici.'}</p>}
      </div></div>
    </div>
  )
}
