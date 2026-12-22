/** Lignes de bordereau de livraison et de bon de commande : une ligne par article, au format « quantité | désignation | précision ». */
export type DeliveryItem = { qty: number; designation: string; serial: string }
export type OrderItem = { qty: number; designation: string; unit_price: number }

const split = (line: string) => line.split('|').map((x) => x.trim())
const qtyOf = (s: string) => { const n = Number(s.replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : 1 }

/** Accepte « 2 | Routeur | SN123 » ou simplement « Routeur » (quantité 1). */
export function parseDeliveryItems(text: string): DeliveryItem[] {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 100).map((l) => {
    const p = split(l)
    if (p.length >= 2 && /^\d+([.,]\d+)?$/.test(p[0])) return { qty: qtyOf(p[0]), designation: p[1], serial: p[2] ?? '' }
    return { qty: 1, designation: p[0], serial: p[1] ?? '' }
  }).filter((i) => i.designation)
}
/** Accepte « 3 | Câble réseau | 2500 » (quantité, désignation, prix unitaire). */
export function parseOrderItems(text: string): OrderItem[] {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 100).map((l) => {
    const p = split(l)
    const hasQty = p.length >= 2 && /^\d+([.,]\d+)?$/.test(p[0])
    const [q, d, pr] = hasQty ? [p[0], p[1], p[2] ?? '0'] : ['1', p[0], p[1] ?? '0']
    const price = Number(String(pr).replace(/\s/g, '').replace(',', '.'))
    return { qty: qtyOf(q), designation: d, unit_price: Number.isFinite(price) && price >= 0 ? price : 0 }
  }).filter((i) => i.designation)
}
export const itemsToText = (items: { qty: number; designation: string; serial?: string; unit_price?: number }[]) =>
  items.map((i) => [i.qty, i.designation, i.serial ?? i.unit_price ?? ''].join(' | ').replace(/ \| $/, '')).join('\n')
export const orderTotal = (items: OrderItem[]) => items.reduce((s, i) => s + i.qty * i.unit_price, 0)

export const DN_STATUS: Record<string, string> = { brouillon: 'Brouillon', livre: 'Livré' }
export const PO_STATUS: Record<string, string> = { brouillon: 'Brouillon', commande: 'Commandé', recu: 'Reçu', annule: 'Annulé' }
