import PreviewModal from '@/components/admin/PreviewModal'
import LiveFilter from '@/components/admin/LiveFilter'
import SourcePicker, { type Source } from '@/components/admin/SourcePicker'
import { sessionClient } from '@/lib/supabase'
import { day, money } from '@/lib/adminList'
import { can, type Access } from '@/lib/access'
import { DN_STATUS, PO_STATUS, itemsToText, orderTotal, type DeliveryItem, type OrderItem } from '@/lib/logistics'
import { deleteDeliveryNote, deletePurchaseOrder, saveDeliveryNote, savePurchaseOrder, updateDeliveryStatus, updatePurchaseStatus } from '@/app/logistics-actions'

type DN = { id: string; number: string; client_name: string; delivered_on: string; items: DeliveryItem[]; status: string; receiver_name: string | null }
type PO = { id: string; number: string; supplier_name: string; ordered_on: string; expected_on: string | null; items: OrderItem[]; status: string }

/** Onglet « Livraisons et achats » : bordereaux de livraison (ventes) et bons de commande (acquisitions de matériel). */
export default async function Logistique({ a, invoiceId, expenseId, quoteId, blExpenseId }: { a: Access; invoiceId?: string; expenseId?: string; quoteId?: string; blExpenseId?: string }) {
  const db = (await sessionClient())!
  const write = can(a, 'compta.compta.ecrire'), del = can(a, 'compta.compta.supprimer')
  const [dnRes, poRes] = await Promise.all([
    db.from('acc_delivery_notes').select('id, number, client_name, delivered_on, items, status, receiver_name').order('created_at', { ascending: false }).limit(300),
    db.from('acc_purchase_orders').select('id, number, supplier_name, ordered_on, expected_on, items, status').order('created_at', { ascending: false }).limit(300),
  ])
  if (dnRes.error || poRes.error) return <p className="a-empty">Les bordereaux et bons de commande seront disponibles dès que la migration 0066 sera appliquée à la base.</p>
  const notes = (dnRes.data ?? []) as unknown as DN[], orders = (poRes.data ?? []) as unknown as PO[]

  // Documents d'origine proposables pour un bordereau : factures, devis, proformas et dépenses.
  const [{ data: sInv }, { data: sQuo }, { data: sExp }] = await Promise.all([
    db.from('acc_invoices').select('id, number, client_name, subject').neq('status', 'annulee').order('created_at', { ascending: false }).limit(300),
    db.from('quotes').select('id, kind, number, client_name, subject').order('created_at', { ascending: false }).limit(300),
    db.from('acc_expenses').select('id, spent_on, category, beneficiary, description').order('spent_on', { ascending: false }).limit(300),
  ])
  const sources: Source[] = [
    ...(sInv ?? []).map((i) => ({ type: 'facture' as const, id: i.id as string, label: String(i.number), sub: `${i.client_name}${i.subject ? ` · ${i.subject}` : ''}` })),
    ...(sQuo ?? []).map((x) => ({ type: (x.kind === 'proforma' ? 'proforma' : 'devis') as 'proforma' | 'devis', id: x.id as string, label: String(x.number), sub: `${x.client_name}${x.subject ? ` · ${x.subject}` : ''}` })),
    ...(sExp ?? []).map((e) => ({ type: 'depense' as const, id: e.id as string, label: `${e.category} · ${day(e.spent_on as string)}`, sub: `${e.beneficiary ?? ''}${e.description ? ` · ${e.description}` : ''}` })),
  ]

  // Préremplissage depuis une facture (et son devis) ou une dépense.
  let dn: { client_name?: string; client_phone?: string; items?: string; invoice_id?: string; quote_id?: string } = {}
  if (invoiceId) {
    const { data: inv } = await db.from('acc_invoices').select('id, number, client_name, client_phone, subject, quote_id').eq('id', invoiceId).maybeSingle()
    if (inv) {
      let text = inv.subject ? `1 | ${inv.subject}` : ''
      if (inv.quote_id) {
        const { data: its } = await db.from('quote_items').select('qty, designation, position').eq('quote_id', inv.quote_id).order('position')
        if (its?.length) text = itemsToText(its.map((i) => ({ qty: Number(i.qty), designation: String(i.designation) })))
      }
      dn = { client_name: inv.client_name, client_phone: inv.client_phone ?? '', items: text, invoice_id: inv.id, quote_id: inv.quote_id ?? undefined }
    }
  }
  if (!invoiceId && quoteId) {
    const { data: q } = await db.from('quotes').select('id, client_name, phone, subject').eq('id', quoteId).maybeSingle()
    if (q) {
      const { data: its } = await db.from('quote_items').select('qty, designation, position').eq('quote_id', q.id).order('position')
      const text = its?.length ? itemsToText(its.map((i) => ({ qty: Number(i.qty), designation: String(i.designation) }))) : q.subject ? `1 | ${q.subject}` : ''
      dn = { client_name: q.client_name, client_phone: q.phone ?? '', items: text, quote_id: q.id }
    }
  }
  if (!invoiceId && !quoteId && blExpenseId) {
    const { data: e } = await db.from('acc_expenses').select('beneficiary, description').eq('id', blExpenseId).maybeSingle()
    if (e) dn = { client_name: e.beneficiary ?? '', items: `1 | ${e.description || 'Matériel'}` }
  }
  let po: { supplier?: string; items?: string; expense_id?: string } = {}
  if (expenseId) {
    const { data: e } = await db.from('acc_expenses').select('id, beneficiary, description, amount').eq('id', expenseId).maybeSingle()
    if (e) po = { supplier: e.beneficiary ?? '', items: `1 | ${e.description || 'Matériel'} | ${Math.round(Number(e.amount))}`, expense_id: e.id }
  }

  return (
    <>
      <h2 className="h3">Bordereaux de livraison</h2>
      {write && <details className="a-card g-box" open={!!(invoiceId || quoteId || blExpenseId)}><summary>Nouveau bordereau de livraison</summary>
        <form action={saveDeliveryNote} className="g-form" key={`${dn.invoice_id ?? ''}${dn.quote_id ?? ''}${dn.client_name ?? ''}${dn.items ?? ''}`}>
          <SourcePicker sources={sources} />
          {dn.invoice_id && <input type="hidden" name="invoice_id" value={dn.invoice_id} />}
          {dn.quote_id && <input type="hidden" name="quote_id" value={dn.quote_id} />}
          <label>Client *<input name="client_name" defaultValue={dn.client_name} required /></label>
          <label>Téléphone du client<input name="client_phone" defaultValue={dn.client_phone} /></label>
          <label>Lieu de livraison<input name="delivery_address" /></label>
          <label>Date de livraison<input name="delivered_on" type="date" defaultValue={new Date().toISOString().slice(0, 10)} /></label>
          <label className="wide">Articles livrés * (une ligne par article : quantité | désignation | n° de série)
            <textarea name="items" rows={5} defaultValue={dn.items} placeholder={'2 | Routeur Wi-Fi 6 | SN-001, SN-002\n1 | Switch 24 ports'} required />
          </label>
          <label>Statut<select name="status" defaultValue="brouillon"><option value="brouillon">Brouillon</option><option value="livre">Livré</option></select></label>
          <label>Réceptionné par<input name="receiver_name" /></label>
          <label className="wide">Remarques<input name="notes" /></label>
          <button className="btn btn-primary">Créer le bordereau</button>
        </form>
      </details>}
      <LiveFilter placeholder="Rechercher un bordereau : numéro, client…" filters={[{ key: 'statut', label: 'Statut', options: Object.entries(DN_STATUS) as [string, string][] }]}>
      <div className="a-card"><div className="scroll"><table className="a-table">
        <thead><tr><th>Bordereau</th><th>Client</th><th>Date</th><th>Articles</th><th>Statut</th><th>Actions</th></tr></thead>
        <tbody>{notes.map((n) => <tr key={n.id} data-f-statut={n.status}>
          <td><b>{n.number}</b></td><td>{n.client_name}</td><td>{day(n.delivered_on)}</td><td>{n.items.length}</td>
          <td><span className={`badge-q ${n.status === 'livre' ? 'accepte' : ''}`}>{DN_STATUS[n.status] ?? n.status}</span></td>
          <td>
            <PreviewModal src={`/admin/bordereau/${n.id}?embed=1`} title={`Bordereau ${n.number}`} />
            {write && <details className="g-sec"><summary>Statut</summary><form action={updateDeliveryStatus} className="g-mini"><input type="hidden" name="id" value={n.id} />
              <select name="status" defaultValue={n.status}><option value="brouillon">Brouillon</option><option value="livre">Livré</option></select>
              <input name="receiver_name" placeholder="Réceptionné par" defaultValue={n.receiver_name ?? ''} /><button className="btn btn-ghost">Enregistrer</button></form></details>}
            {del && <details className="g-sec danger"><summary>Supprimer</summary><form action={deleteDeliveryNote} className="g-mini"><input type="hidden" name="id" value={n.id} /><button className="btn btn-danger">Confirmer la suppression</button></form></details>}
          </td></tr>)}</tbody>
      </table>{notes.length === 0 && <p className="a-empty">Aucun bordereau. Créez-en un ici ou depuis une facture (lien « Bordereau de livraison »).</p>}</div></div>
      </LiveFilter>

      <h2 className="h3" style={{ marginTop: 28 }}>Bons de commande (acquisition de matériel)</h2>
      {write && <details className="a-card g-box" open={!!expenseId}><summary>Nouveau bon de commande</summary>
        <form action={savePurchaseOrder} className="g-form">
          {po.expense_id && <input type="hidden" name="expense_id" value={po.expense_id} />}
          <label>Fournisseur *<input name="supplier_name" defaultValue={po.supplier} required /></label>
          <label>Contact du fournisseur<input name="supplier_contact" /></label>
          <label>Date de commande<input name="ordered_on" type="date" defaultValue={new Date().toISOString().slice(0, 10)} /></label>
          <label>Livraison souhaitée le<input name="expected_on" type="date" /></label>
          <label>Lieu de livraison<input name="delivery_place" /></label>
          <label className="wide">Articles commandés * (une ligne par article : quantité | désignation | prix unitaire FCFA)
            <textarea name="items" rows={5} defaultValue={po.items} placeholder={'10 | Câble réseau Cat6 305 m | 85000\n2 | Onduleur 1500 VA | 120000'} required />
          </label>
          <label>Statut<select name="status" defaultValue="brouillon">{Object.entries(PO_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="wide">Remarques<input name="notes" /></label>
          <button className="btn btn-primary">Créer le bon de commande</button>
        </form>
      </details>}
      <LiveFilter placeholder="Rechercher un bon de commande : numéro, fournisseur…" filters={[{ key: 'statut', label: 'Statut', options: Object.entries(PO_STATUS) as [string, string][] }]}>
      <div className="a-card"><div className="scroll"><table className="a-table">
        <thead><tr><th>Bon</th><th>Fournisseur</th><th>Commande</th><th>Attendu</th><th className="num">Total</th><th>Statut</th><th>Actions</th></tr></thead>
        <tbody>{orders.map((o) => <tr key={o.id} data-f-statut={o.status}>
          <td><b>{o.number}</b></td><td>{o.supplier_name}</td><td>{day(o.ordered_on)}</td><td>{o.expected_on ? day(o.expected_on) : '—'}</td>
          <td className="num">{money(orderTotal(o.items))}</td>
          <td><span className={`badge-q ${o.status === 'recu' ? 'accepte' : ''}`}>{PO_STATUS[o.status] ?? o.status}</span></td>
          <td>
            <PreviewModal src={`/admin/bon-commande/${o.id}?embed=1`} title={`Bon de commande ${o.number}`} />
            {write && <details className="g-sec"><summary>Statut</summary><form action={updatePurchaseStatus} className="g-mini"><input type="hidden" name="id" value={o.id} />
              <select name="status" defaultValue={o.status}>{Object.entries(PO_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><button className="btn btn-ghost">Enregistrer</button></form></details>}
            {del && <details className="g-sec danger"><summary>Supprimer</summary><form action={deletePurchaseOrder} className="g-mini"><input type="hidden" name="id" value={o.id} /><button className="btn btn-danger">Confirmer la suppression</button></form></details>}
          </td></tr>)}</tbody>
      </table>{orders.length === 0 && <p className="a-empty">Aucun bon de commande. Créez-en un ici ou depuis une dépense de type « matériel ».</p>}</div></div>
      </LiveFilter>
    </>
  )
}
