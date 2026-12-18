import { describe, expect, it } from 'vitest'
import { discountOf, formatXof, priceOf } from '../format'

describe('prix', () => {
  it('formate en FCFA', () => expect(formatXof(1500)).toContain('FCFA'))
  it('sans remise, le prix est inchangé', () => expect(priceOf({ price_xof: 10000 })).toBe(10000))
  it('applique une remise valide', () => {
    const p = { price_xof: 10000, discount_percent: 10, discount_ends: '2999-01-01' }
    expect(discountOf(p)).toBe(10)
    expect(priceOf(p)).toBe(9000)
  })
  it('ignore une remise expirée', () => {
    expect(priceOf({ price_xof: 10000, discount_percent: 10, discount_ends: '2000-01-01' })).toBe(10000)
  })
})
