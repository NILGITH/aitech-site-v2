export const formatXof = (n: number) => new Intl.NumberFormat('fr-FR').format(n) + ' FCFA'

export type Priced = { price_xof: number; discount_percent?: number | null; discount_ends?: string | null; discount_label?: string | null }
/** Remise en cours ? (pourcentage > 0 et date de fin non dépassée) */
export function discountOf(p: Priced): number {
  const d = p.discount_percent ?? 0
  if (d <= 0) return 0
  if (p.discount_ends && p.discount_ends < new Date().toISOString().slice(0, 10)) return 0
  return d
}
/** Prix réellement facturé : le même calcul que la base. */
export const priceOf = (p: Priced) => { const d = discountOf(p); return d ? Math.round((p.price_xof * (100 - d)) / 100) : p.price_xof }
