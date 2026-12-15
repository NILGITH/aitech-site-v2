const KEY = 'aitech_cart'
export type Cart = Record<string, number>
/** Panier gardé dans le navigateur : partagé entre la boutique et les pages de détail. */
export function readCart(): Cart {
  try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return v && typeof v === 'object' ? v : {} } catch { return {} }
}
/** `added` : nom du produit qui vient d'être ajouté (affiche l'invitation à aller au panier). */
export function writeCart(c: Cart, added?: string) {
  try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(c).filter(([, n]) => n > 0)))); window.dispatchEvent(new CustomEvent('aitech-cart', { detail: { added } })) } catch { /* stockage indisponible */ }
}
export const CART_EVENT = 'aitech-cart'
