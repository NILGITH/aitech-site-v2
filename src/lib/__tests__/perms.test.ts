import { describe, expect, it } from 'vitest'
import { ALL_LEAVES, CATALOG, compress, covers, expand, hasPerm } from '../perms'

describe('autorisations hiérarchiques', () => {
  it('le droit * couvre tout', () => {
    expect(covers('*', 'compta.encaissements.creer')).toBe(true)
    expect(hasPerm(['*'], 'nimporte.quoi')).toBe(true)
  })
  it('un module couvre ses menus et actions, pas un autre module', () => {
    expect(covers('taches', 'taches.suivi')).toBe(true)
    expect(covers('taches', 'tachesx')).toBe(false)
    expect(hasPerm(['taches'], 'courriers')).toBe(false)
  })
  it('personne ni liste vide n’ont aucun droit', () => {
    expect(hasPerm(null, 'taches')).toBe(false)
    expect(hasPerm(undefined, 'taches')).toBe(false)
    expect(hasPerm([], 'taches')).toBe(false)
  })
  it('une clé donne accès à l’écran parent, pas à une clé voisine', () => {
    const k = ALL_LEAVES.find((l) => l.includes('.'))!
    const [parent] = k.split('.')
    expect(hasPerm([k], parent)).toBe(true)
    expect(hasPerm([k], `${k}x`)).toBe(false)
    expect(hasPerm([k], 'module.inconnu')).toBe(false)
  })
  it('expand puis compress redonne le même ensemble de droits', () => {
    const m = CATALOG[0]
    const set = expand([m.key])
    expect(set.size).toBeGreaterThan(0)
    expect(compress(set)).toContain(m.key)
  })
  it('expand("*") renvoie toutes les feuilles', () => {
    expect(expand(['*']).size).toBe(new Set(ALL_LEAVES).size)
  })
})
