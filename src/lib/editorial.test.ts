import { describe, expect, it } from 'vitest'
import { chunkText, cleanAiPosts, readTable, toDay, toTime } from './editorial'

describe('calendrier éditorial', () => {
  it('lit les dates sous plusieurs formes', () => {
    expect(toDay('2027-01-05', 2027)).toBe('2027-01-05')
    expect(toDay('05/01/2027', 2027)).toBe('2027-01-05')
    expect(toDay('5/1', 2027)).toBe('2027-01-05')
    expect(toDay('12 janvier 2027', 2026)).toBe('2027-01-12')
    expect(toDay('3 février', 2027)).toBe('2027-02-03')
    expect(toDay(46027, 2027)).toBe('2026-01-05')
    expect(toDay('31/02/2027', 2027)).toBe('')
  })
  it('lit les heures', () => {
    expect(toTime('9h30')).toBe('09:30')
    expect(toTime('18:00')).toBe('18:00')
    expect(toTime(0.5)).toBe('12:00')
  })
  it('lit un tableau quelconque', () => {
    const t = readTable([['Planning T1'], ['Date', 'Entreprise', 'Réseau', 'Sujet', 'Texte'], ['05/01/2027', 'AITECH CI', 'LinkedIn', 'Offre fibre', 'Texte'], ['', '', '', '', ''], ['x', 'A', 'B', 'C', 'D']], 2027, 'Défaut')
    expect(t).toHaveLength(1)
    expect(t![0]).toMatchObject({ day: '2027-01-05', page: 'AITECH CI', networks: 'LinkedIn', theme: 'Offre fibre' })
    expect(readTable([['a', 'b', 'c'], ['1', '2', '3']], 2027, 'X')).toBeNull()
  })
  it('nettoie la réponse de l\'IA', () => {
    const p = cleanAiPosts([{ date: '2027-02-01', page: 'A', theme: 'T' }, { date: 'n/a', theme: 'Z' }, { date: '02/02/2027', hook: 'Accroche' }], 2027, 'D')
    expect(p.map((x) => [x.day, x.page, x.theme])).toEqual([['2027-02-01', 'A', 'T'], ['2027-02-02', 'D', 'Accroche']])
  })
  it('découpe par lignes entières', () => {
    const c = chunkText(Array.from({ length: 50 }, (_, i) => `ligne ${i} ${'x'.repeat(100)}`).join('\n'), 1000)
    expect(c.length).toBeGreaterThan(3)
    expect(c.every((x) => x.length < 1200)).toBe(true)
  })
})
