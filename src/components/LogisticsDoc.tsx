import { Foot } from '@/components/QuoteDoc'
import { inWords, money } from '@/lib/quotes'
import { orderTotal, type DeliveryItem, type OrderItem } from '@/lib/logistics'

const dateFr = (d: string) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`))

export type DeliveryNote = { number: string; client_name: string; client_phone: string | null; delivery_address: string | null; delivered_on: string; items: DeliveryItem[]; status: string; receiver_name: string | null; notes: string | null; invoice_number?: string | null }
export type PurchaseOrder = { number: string; supplier_name: string; supplier_contact: string | null; ordered_on: string; expected_on: string | null; delivery_place: string | null; items: OrderItem[]; notes: string | null }

function Sign({ left, stamp }: { left: string; stamp?: string | null }) {
  return (
    <div className="qd-sign">
      <div><b>{left}</b><small>Nom, date, signature et cachet</small></div>
      <div><b>AITECH CI</b>{stamp ? <img className="qd-stamp-img" src={stamp} alt="Cachet AITECH Côte d’Ivoire" /> : <span className="qd-stamp">AITECH<br />Côte d’Ivoire</span>}<small>Petronil DAGA</small></div>
    </div>
  )
}

export function DeliveryDoc({ d, stamp }: { d: DeliveryNote; stamp?: string | null }) {
  return (
    <article className="qd">
      <section className="qd-page">
        <img className="qd-logo" src="/images/logo.png" alt="AITECH" />
        <div className="qd-head">
          <p><u><b>BORDEREAU DE LIVRAISON N° :</b></u> {d.number}</p>
          {d.invoice_number && <p><u><b>Facture liée :</b></u> {d.invoice_number}</p>}
          <p><u><b>Client :</b></u> {d.client_name}{d.client_phone ? ` · ${d.client_phone}` : ''}</p>
          {d.delivery_address && <p><u><b>Lieu de livraison :</b></u> {d.delivery_address}</p>}
          <p className="qd-date">Abidjan, le {dateFr(d.delivered_on)}</p>
        </div>
        <table className="qd-table">
          <thead><tr><th style={{ width: 52 }}>QTÉ</th><th>Désignation</th><th style={{ width: '28%' }}>N° de série / précision</th></tr></thead>
          <tbody>{d.items.map((i, k) => <tr key={k}><td>{String(Number(i.qty)).padStart(2, '0')}</td><td>{i.designation}</td><td>{i.serial}</td></tr>)}</tbody>
        </table>
        <div className="qd-nb"><p><b>NB :</b></p><ul>
          <li>Le client vérifie les articles à la réception ; toute réserve doit être notée ci-dessous.</li>
          {d.notes && <li>{d.notes}</li>}
          {d.receiver_name && <li>Réceptionné par : {d.receiver_name}</li>}
        </ul></div>
        <Sign left={`${d.client_name} · réception`} stamp={stamp} />
        <Foot />
      </section>
    </article>
  )
}

export function PurchaseDoc({ p, stamp }: { p: PurchaseOrder; stamp?: string | null }) {
  const total = orderTotal(p.items)
  return (
    <article className="qd">
      <section className="qd-page">
        <img className="qd-logo" src="/images/logo.png" alt="AITECH" />
        <div className="qd-head">
          <p><u><b>BON DE COMMANDE N° :</b></u> {p.number}</p>
          <p><u><b>Fournisseur :</b></u> {p.supplier_name}{p.supplier_contact ? ` · ${p.supplier_contact}` : ''}</p>
          {p.delivery_place && <p><u><b>Livraison à :</b></u> {p.delivery_place}</p>}
          {p.expected_on && <p><u><b>Livraison souhaitée le :</b></u> {dateFr(p.expected_on)}</p>}
          <p className="qd-date">Abidjan, le {dateFr(p.ordered_on)}</p>
        </div>
        <table className="qd-table">
          <thead><tr><th style={{ width: 52 }}>QTÉ</th><th>Désignation</th><th style={{ width: 110 }}>Prix U. FCFA</th><th style={{ width: 120 }}>Total FCFA</th></tr></thead>
          <tbody>
            {p.items.map((i, k) => <tr key={k}><td>{String(Number(i.qty)).padStart(2, '0')}</td><td>{i.designation}</td><td className="qd-r">{money(i.unit_price)}</td><td className="qd-r">{money(i.qty * i.unit_price)}</td></tr>)}
            <tr className="qd-total"><td colSpan={3}>TOTAL</td><td className="qd-r">{money(total)}</td></tr>
          </tbody>
        </table>
        <p className="qd-words"><i>Arrêté le présent bon de commande à la somme de : <b>{inWords(total)}</b></i></p>
        {p.notes && <div className="qd-nb"><p><b>NB :</b></p><ul><li>{p.notes}</li></ul></div>}
        <Sign left={`${p.supplier_name} · accusé de réception`} stamp={stamp} />
        <Foot />
      </section>
    </article>
  )
}
