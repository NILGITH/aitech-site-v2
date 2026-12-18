import { beforeEach, describe, expect, it } from 'vitest'
import { hit, resetRateLimits } from '../ratelimit'

describe('limite de débit par adresse', () => {
  beforeEach(() => resetRateLimits())
  it('accepte jusqu’au maximum puis refuse', () => {
    expect([1, 2, 3].map(() => hit('a', 3, 1000, 0))).toEqual([true, true, true])
    expect(hit('a', 3, 1000, 10)).toBe(false)
  })
  it('libère après la fenêtre', () => {
    for (let i = 0; i < 3; i++) hit('b', 3, 1000, 0)
    expect(hit('b', 3, 1000, 500)).toBe(false)
    expect(hit('b', 3, 1000, 1500)).toBe(true)
  })
  it('compte séparément chaque clé', () => {
    for (let i = 0; i < 3; i++) hit('c', 3, 1000, 0)
    expect(hit('d', 3, 1000, 0)).toBe(true)
  })
})
