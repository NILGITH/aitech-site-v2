import Link from 'next/link'
import { notFound } from 'next/navigation'
import { can, requirePerm } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { convertToProforma, deleteQuote, markSent, setQuoteState } from '@/app/devis-actions'
import { invoiceFromQuote } from '@/app/gestion-actions'
import { SITE_URL } from '@/lib/site'
import EyeLink from '@/components/admin/EyeLink'
import { KIND_LABEL, STATUS_LABEL, type Quote } from '@/lib/quotes'
import QuoteEditor from './QuoteEditor'
import ConfirmButton from '@/components/admin/ConfirmButton'

export const dynamic = 'force-dynamic'

export default async function DocumentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ erreur?: string }> }) {
  const access = await requirePerm('devis.documents.voir')
  const [{ id }, { erreur }] = await Promise.all([params, searchParams])
  const db = (await sessionClient())!
  const { data } = await db.from('quotes').select('*, items:quote_items(*)').eq('id', id).maybeSingle()
  if (!data) notFound()
  const q = { ...data, items: [...(data.items ?? [])].sort((a: { position: number }, b: { position: number }) => a.position - b.position) } as Quote & { token: string }
  const canInvoice = can(access, 'compta.compta.ecrire')
  const [{ data: child }, { data: parent }, { data: req }, { data: invoice }] = await Promise.all([
    db.from('quotes').select('id, number').eq('parent_id', id).limit(1).maybeSingle(),
    q.parent_id ? db.from('quotes').select('id, number').eq('id', q.parent_id).maybeSingle() : Promise.resolve({ data: null }),
    q.request_id ? db.from('quote_requests').select('status').eq('id', q.request_id).maybeSingle() : Promise.resolve({ data: null }),
    canInvoice ? db.from('acc_invoices').select('id, number').eq('quote_id', id).neq('status', 'annulee').limit(1).maybeSingle() : Promise.resolve({ data: null }),
  ])
  const { data: mem } = await db.from('admins').select('full_name, email').eq('active', true).order('full_name')
  const members = ((mem ?? []) as { full_name: string | null; email: string | null }[]).filter((m) => m.email).map((m) => ({ name: m.full_name || m.email!, email: m.email! }))
  const closed = req?.status === 'done' || req?.status === 'archived'
  const locked = closed || q.status !== 'brouillon'
  const link = `${SITE_URL}/document/${q.token}`
  const state = (status: string, label: string, cls = 'btn small ghost') => <form action={setQuoteState}><input type="hidden" name="id" value={q.id} /><input type="hidden" name="status" value={status} /><button className={cls} type="submit">{label}</button></form>
  return (
    <div className="stack">
      <div className="a-head">
        <div>
          <p><Link href="/admin/documents">← Devis et proformas</Link></p>
          <h1 className="h2">{KIND_LABEL[q.kind]} {q.number} <span className={`badge-q ${(q as { archived?: boolean }).archived ? 'archive' : q.status}`}>{(q as { archived?: boolean }).archived ? 'Archivé' : STATUS_LABEL[q.status]}</span>{closed && <EyeLink href={`/admin/apercu/${q.id}`} />}</h1>
          <p>
            {q.sent_at && <>Envoyé le {new Date(q.sent_at).toLocaleDateString('fr-FR')} par {q.sent_via}{q.viewed_at ? ' · consulté par le client' : ''}. </>}
            {q.accepted_at && <>Bon pour accord le {new Date(q.accepted_at).toLocaleDateString('fr-FR')}{q.accepted_by ? ` (${q.accepted_by})` : ''}. </>}
            {parent && <>Issu du devis <Link href={`/admin/documents/${parent.id}`}>{parent.number}</Link>. </>}
            {child && <>Proforma associée : <Link href={`/admin/documents/${child.id}`}>{child.number}</Link>. </>}
          </p>
        </div>
      </div>
      {erreur === 'verrouille' && <p className="notice err" role="alert">La demande est « Traitée » : ce document est verrouillé.</p>}
      {erreur === 'conversion' && <p className="notice err" role="alert">La conversion en proforma n’a pas pu se faire. Réessayez.</p>}
      {closed && <p className="notice" role="status">La demande liée est « Traitée » : ce document n’est plus modifiable. Pour le modifier, repassez d’abord la demande en « En cours » dans « Demandes de devis ».</p>}
      <div className="qe-bar">
        <Link className="btn small" href={`/admin/apercu/${q.id}`} target="_blank">Aperçu, impression et PDF</Link>
        <a className="btn small dark" href={`/api/documents/${q.id}/pdf`} download>Télécharger le PDF</a>
        {q.kind === 'devis' && !child && !closed && <form action={convertToProforma}><input type="hidden" name="id" value={q.id} /><button className="btn small dark" type="submit">Convertir en proforma</button></form>}
        {q.kind === 'devis' && child && <Link className="btn small dark" href={`/admin/documents/${child.id}`}>Ouvrir la proforma</Link>}
        {q.kind === 'proforma' && canInvoice && !invoice && <form action={invoiceFromQuote}><input type="hidden" name="quote_id" value={q.id} /><button className="btn small" type="submit">Convertir en facture</button></form>}
        {invoice && <Link className="btn small" href={`/admin/compta?q=${encodeURIComponent(invoice.number)}`}>Voir la facture {invoice.number}</Link>}
        {locked && !closed && state('brouillon', 'Rouvrir en brouillon')}
        {q.status === 'brouillon' && !closed && <form action={markSent}><input type="hidden" name="id" value={q.id} /><button className="btn small ghost" type="submit">Marquer comme envoyé (lien transmis à la main)</button></form>}
        {q.status === 'envoye' && !closed && <>{state('accepte', 'Marquer accepté', 'btn small')}{state('refuse', 'Marquer refusé')}{state('expire', 'Marquer expiré')}</>}
        {q.status !== 'brouillon' && <a className="btn small ghost" href={link} target="_blank" rel="noreferrer">Voir la page du client</a>}
        {q.status === 'brouillon' && !closed && <form action={deleteQuote}><input type="hidden" name="id" value={q.id} /><ConfirmButton message="Supprimer définitivement ce brouillon ?" className="btn small ghost">Supprimer le brouillon</ConfirmButton></form>}
      </div>
      <QuoteEditor key={`${q.id}-${q.status}-${q.updated_at ?? ''}`} quote={q} locked={locked} members={members} />
    </div>
  )
}
