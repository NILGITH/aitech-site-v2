import Link from 'next/link'
import { can, getAccess, requirePerm } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { bulkDocuments, createBlankQuote, createQuoteFromFile, deleteDocument, transformDocument } from '@/app/devis-actions'
import SelectAll from '@/components/admin/SelectAll'
import PreviewModal from '@/components/admin/PreviewModal'
import PwField from '@/components/admin/PwField'
import { day } from '@/lib/adminList'
import LiveFilter from '@/components/admin/LiveFilter'
import EyeLink from '@/components/admin/EyeLink'
import { KIND_LABEL, MODEL_HINT, MODEL_LABEL, STATUS_LABEL, money, totals, type QItem, type QuoteKind, type QuoteModel, type QuoteStatus } from '@/lib/quotes'

export const maxDuration = 60

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Devis et proformas' }

type Row = { model: QuoteModel; archived: boolean; id: string; kind: QuoteKind; number: string; status: QuoteStatus; client_name: string; subject: string | null; tva_rate: number; issued_on: string; sent_at: string | null; viewed_at: string | null; items: QItem[] }

export default async function Documents({ searchParams }: { searchParams: Promise<{ type?: string; erreur?: string; ok?: string; err?: string }> }) {
  await requirePerm('devis.documents.voir')
  const { type, erreur, ok, err } = await searchParams
  const db = (await sessionClient())!
  const { data } = await db.from('quotes').select('id, kind, model, number, status, archived, client_name, subject, tva_rate, issued_on, sent_at, viewed_at, items:quote_items(qty, unit_price, offered, discount_type, discount_value)').is('converted_to', null).order('created_at', { ascending: false }).limit(300)
  const all = (data ?? []) as unknown as Row[]
  const a = await getAccess()
  const canConvert = can(a, 'devis.documents.creer'), canInvoice = can(a, 'compta.compta.ecrire'), canDelete = can(a, 'devis.documents.supprimer'), canBL = can(a, 'compta.compta.ecrire')
  const [{ data: invoiced }, { data: children }] = await Promise.all([
    db.from('acc_invoices').select('quote_id, number').not('quote_id', 'is', null).neq('status', 'annulee'),
    db.from('quotes').select('parent_id, id, number').eq('kind', 'proforma').not('parent_id', 'is', null),
  ])
  const invoice = new Map((invoiced ?? []).map((i) => [i.quote_id as string, i.number as string]))
  const proformaOf = new Map((children ?? []).map((c) => [c.parent_id as string, c.number as string]))
  const rows = type === 'devis' || type === 'proforma' ? all.filter((r) => r.kind === type) : all
  const tab = (v: string | undefined, label: string, n: number) => <Link key={label} href={v ? `/admin/documents?type=${v}` : '/admin/documents'} aria-current={type === v || (!type && !v) ? 'page' : undefined}>{label} ({n})</Link>
  return (
    <div className="stack">
      <div className="a-head">
        <div><h1 className="h2">Devis et proformas</h1><p>Chaque demande du site devient un devis (offre technique et financière), puis une proforma en un clic. Les documents sont envoyés au client par un lien.</p></div>
        <div className="qe-bar">
          {(['materiel', 'projet', 'service', 'formation', 'proforma'] as const).map((m) => (
            <form key={m} action={createBlankQuote}><input type="hidden" name="model" value={m} /><button className={m === 'proforma' ? 'btn small ghost' : 'btn small'} type="submit" title={MODEL_HINT[m]}>{m === 'proforma' ? 'Nouvelle proforma' : `Devis · ${MODEL_LABEL[m]}`}</button></form>
          ))}
        </div>
      </div>
      <details className="a-card" style={{ padding: 14 }}>
        <summary><strong>Créer à partir d’un fichier</strong> <span className="muted">(demande de prix, liste de matériel, devis fournisseur, Excel, PDF, image, Word)</span></summary>
        <form action={createQuoteFromFile} className="tk-form" style={{ marginTop: 10 }}>
          <div className="field"><label htmlFor="qf-f">Fichier *</label><input id="qf-f" name="file" type="file" required accept=".pdf,.xlsx,.csv,.txt,.md,.docx,.png,.jpg,.jpeg,.webp,.html,.eml" /></div>
          <div className="two">
            <div className="field"><label htmlFor="qf-m">Type de document</label><select id="qf-m" name="model" defaultValue="proforma"><option value="proforma">Proforma</option><option value="materiel">Devis matériel</option><option value="projet">Devis projet</option><option value="service">Devis service</option><option value="formation">Devis formation</option></select></div>
            <div className="field"><label htmlFor="qf-n">Précision (facultatif)</label><input id="qf-n" name="note" placeholder="Ex. client : Société X, remise de 5 %" /></div>
          </div>
          <p className="muted" style={{ margin: 0 }}>L’IA remplit le client et les lignes ; les prix absents du fichier restent à saisir. Vous relisez et complétez avant tout envoi. 3,8 Mo maximum.</p>
          <button className="btn" type="submit" style={{ alignSelf: 'flex-start' }}>Créer le document</button>
        </form>
      </details>
      {ok && <p className="g-ok" role="status">{ok}</p>}
      {err && <p className="g-err" role="alert">{err}</p>}
      {erreur && <p className="notice err" role="alert">Le document n’a pas pu être créé. Réessayez.</p>}
      <nav className="tk-tabs" aria-label="Filtrer par type">
        {tab(undefined, 'Tous', all.length)}{tab('devis', 'Devis', all.filter((r) => r.kind === 'devis').length)}{tab('proforma', 'Proformas', all.filter((r) => r.kind === 'proforma').length)}
      </nav>
      <LiveFilter placeholder="Rechercher : numéro, client, objet, montant…" filters={[{ key: 'statut', label: 'Statut', options: [...Object.entries(STATUS_LABEL), ['archive', 'Archivé']] as [string, string][] }]}>
      {rows.length > 0 && (canConvert || canDelete) && <form id="bulkform" action={bulkDocuments} className="bulk-bar">
        <SelectAll form="bulkform" />
        <select name="op" defaultValue="" aria-label="Action groupée">
          <option value="" disabled>Action sur la sélection…</option>
          {canConvert && <optgroup label="Transformer"><option value="to_proforma">En proforma</option><option value="to_devis">En devis</option>{canInvoice && <option value="to_facture">En facture</option>}</optgroup>}
          <optgroup label="Statut"><option value="statut_envoye">Marquer envoyé</option><option value="statut_accepte">Marquer accepté</option><option value="statut_refuse">Marquer refusé</option><option value="statut_expire">Marquer expiré</option></optgroup>
          {canDelete && <option value="delete">Supprimer (mot de passe requis)</option>}
        </select>
        <input type="password" name="password" placeholder="Mot de passe (suppression)" autoComplete="current-password" />
        <button className="btn small" type="submit">Appliquer</button>
      </form>}
      <div className="a-card"><div className="scroll">
        <table className="a-table">
          <thead><tr><th style={{ width: 34 }}></th><th>Numéro</th><th>Client</th><th>Objet</th><th>Montant</th><th>Statut</th><th>Date</th><th>Actions</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} data-f-statut={r.archived ? 'archive' : r.status}>
                <td><input className="bulk-pick" type="checkbox" name="ids" value={r.id} form="bulkform" aria-label={`Sélectionner ${r.number}`} /></td>
                <td className="nowrap"><Link href={`/admin/documents/${r.id}`}><strong>{r.number}</strong></Link><span className="a-sub">{r.kind === 'devis' && r.model ? `Devis · ${MODEL_LABEL[r.model]}` : KIND_LABEL[r.kind]}</span></td>
                <td>{r.client_name}</td>
                <td>{r.subject || '—'}</td>
                <td className="nowrap">{money(totals(r.items.map((i) => ({ ...i, designation: '', spec: null, period: null })), r.tva_rate).ttc)} FCFA</td>
                <td><span className={`badge-q ${r.archived ? 'archive' : r.status}`}>{r.archived ? 'Archivé' : STATUS_LABEL[r.status]}</span>{r.archived && <EyeLink href={`/admin/apercu/${r.id}`} />}{r.viewed_at && r.status === 'envoye' && <span className="a-sub">Consulté</span>}</td>
                <td className="nowrap">{day(r.issued_on)}</td>
                <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                  <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                    <PreviewModal src={`/admin/apercu/${r.id}?embed=1`} title={`${r.number} · ${r.client_name}`} downloadHref={`/api/documents/${r.id}/pdf`} />
                    {canBL && <Link className="btn small ghost" href={`/admin/compta?tab=logistique&quote=${r.id}`} title="Créer un bordereau de livraison">Bordereau</Link>}
                    {canConvert && <details className="g-sec" style={{ display: 'inline-block' }}>
                      <summary className="btn small" style={{ cursor: 'pointer' }}>Transformer</summary>
                      <form action={transformDocument} style={{ display: 'grid', gap: 6, marginTop: 6, minWidth: 200 }}>
                        <input type="hidden" name="id" value={r.id} />
                        <label className="a-sub">Transformer en
                          <select name="target" defaultValue="">
                            <option value="" disabled>Choisir…</option>
                            <option value="devis">Devis</option>
                            <option value="proforma">Proforma</option>
                            {canInvoice && <option value="facture">Facture</option>}
                          </select>
                        </label>
                        {invoice.has(r.id) && <span className="a-sub">Déjà facturé : {invoice.get(r.id)}</span>}
                        {proformaOf.has(r.id) && <span className="a-sub">Proforma existante : {proformaOf.get(r.id)}</span>}
                        <button className="btn small" type="submit">Transformer</button>
                      </form>
                    </details>}
                    {canDelete && <details className="g-sec danger" style={{ display: 'inline-block' }}>
                      <summary className="btn small ghost" style={{ cursor: 'pointer' }}>Supprimer</summary>
                      <form action={deleteDocument} className="g-mini" style={{ marginTop: 6, minWidth: 220 }}>
                        <input type="hidden" name="id" value={r.id} />
                        <p className="a-sub" style={{ whiteSpace: 'normal' }}>Suppression définitive de {r.number}.</p>
                        <PwField /><button className="btn small" type="submit">Supprimer définitivement</button>
                      </form>
                    </details>}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="a-empty">Aucun document pour le moment. Ouvrez une demande dans « Demandes de devis » et cliquez sur « Créer le devis », ou créez un document vierge ci-dessus.</p>}
      </div></div>
      </LiveFilter>
    </div>
  )
}
