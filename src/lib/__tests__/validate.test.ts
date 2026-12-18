import { describe, expect, it } from 'vitest'
import { cart, email, enrollForm, firstError, lookupForm, orderForm, phone } from '../validate'

describe('validation des formulaires publics', () => {
  it('e-mail normalisé et refusé si invalide', () => {
    expect(email.parse('  Jean@Exemple.CI ')).toBe('jean@exemple.ci')
    expect(email.safeParse('pas-un-mail').success).toBe(false)
  })
  it('téléphone', () => {
    expect(phone.safeParse('+225 07 00 00 00 00').success).toBe(true)
    expect(phone.safeParse('abc').success).toBe(false)
  })
  it('commande : nom obligatoire', () => {
    const r = orderForm.safeParse({ name: ' ', email: 'a@b.ci', phone: '0700000000' })
    expect(r.success).toBe(false)
    expect(firstError(r)).toBeTruthy()
  })
  it('panier : quantités bornées, vide refusé', () => {
    expect(cart.safeParse({ 'camera-ip': 2 }).success).toBe(true)
    expect(cart.safeParse({}).success).toBe(false)
    expect(cart.safeParse({ x: 0 }).success).toBe(false)
    expect(cart.safeParse({ x: 21 }).success).toBe(false)
  })
  it('inscription valide', () => {
    expect(enrollForm.safeParse({ slug: 'reseaux', name: 'A', email: 'a@b.ci', phone: '0700000000' }).success).toBe(true)
  })
  it('recherche de paiement : référence au bon format uniquement', () => {
    expect(lookupForm.safeParse({ reference: 'ait-1a2b3c4d', email: 'a@b.ci' }).success).toBe(true)
    expect(lookupForm.safeParse({ reference: 'XYZ-1', email: 'a@b.ci' }).success).toBe(false)
  })
  it('firstError renvoie null si tout est valide', () => {
    expect(firstError(orderForm.safeParse({ name: 'A', email: 'a@b.ci', phone: '0700000000' }))).toBeNull()
  })
})
