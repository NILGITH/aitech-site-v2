import { describe, expect, it } from 'vitest'
import { addWorkdays, DEFAULT_WEEK, dayNote, fraction, hoursOf, isWorkday, nextWorkday, prevWorkdayOf, slotsOf, workdaysBetween, type WorkCal } from './workcal'

const cal: WorkCal = {
  week: DEFAULT_WEEK,
  holidays: [
    { day: '2026-12-25', label: 'Noël', kind: 'ferie', yearly: true },
    { day: '2026-12-24', label: 'Veille de Noël', kind: 'apres_midi_off', yearly: false },
    { day: '2027-03-29', label: 'Lundi de Pâques', kind: 'ferie', yearly: false },
  ],
}

describe('calendrier de travail', () => {
  it('week-end et fériés ne sont pas travaillés', () => {
    expect(isWorkday(cal, '2026-12-26')).toBe(false) // samedi
    expect(isWorkday(cal, '2026-12-25')).toBe(false) // Noël
    expect(isWorkday(cal, '2027-12-25')).toBe(false) // fête annuelle (samedi aussi)
    expect(isWorkday(cal, '2026-12-23')).toBe(true)
  })
  it('une demi-journée reste travaillée à moitié', () => {
    expect(fraction(cal, '2026-12-24')).toBe(0.5)
    expect(slotsOf(cal, '2026-12-24')).toEqual([{ from: '08:00', to: '12:00' }])
    expect(hoursOf(cal, '2026-12-23')).toBe(8)
    expect(dayNote(cal, '2026-12-24')).toContain('Après-midi libre')
  })
  it('saute les jours non travaillés', () => {
    expect(nextWorkday(cal, '2026-12-25')).toBe('2026-12-28')
    expect(prevWorkdayOf(cal, '2026-12-27')).toBe('2026-12-24')
    expect(addWorkdays(cal, '2026-12-23', 3)).toBe('2026-12-29')
    expect(addWorkdays(cal, '2026-12-29', -3)).toBe('2026-12-23')
    expect(workdaysBetween(cal, '2026-12-21', '2026-12-31')).toBe(8)
  })
  it('un samedi travaillé compte', () => {
    const sat: WorkCal = { ...cal, week: cal.week.map((w) => (w.dow === 6 ? { ...w, works: true } : w)) }
    expect(isWorkday(sat, '2026-12-26')).toBe(true)
    expect(addWorkdays(sat, '2026-12-24', 1)).toBe('2026-12-26')
  })
})
