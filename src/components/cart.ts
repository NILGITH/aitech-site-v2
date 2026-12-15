const KEY = 'aitech_cart'
export type Cart = Record<string, number>
/** Panier gardé dans le navigateur : partagé entre la boutique et les pages de détail. */
export function readCart(): Cart {
  try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return v && typeof v === 'object' ? v : {} } catch { return {} }
}
export function writeCart(c: Cart) {
  try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(c).filter(([, n]) => n > 0)))); window.dispatchEvent(new Event('aitech-cart')) } catch { /* stockage indisponible */ }
}
export const CART_EVENT = 'aitech-cart'
