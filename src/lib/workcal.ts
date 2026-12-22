/** Calendrier de travail : jours et horaires travaillés, jours fériés et demi-journées. Fonctions pures, utilisables côté serveur comme côté navigateur. */
export type WorkDay = { dow: number; works: boolean; start: string; end: string; bstart: string | null; bend: string | null }
export type HolidayKind = 'ferie' | 'matin_off' | 'apres_midi_off'
export type Holiday = { id?: string; day: string; label: string; kind: HolidayKind; yearly: boolean }
export type WorkCal = { week: WorkDay[]; holidays: Holiday[] }

export const KIND_LABEL: Record<HolidayKind, string> = { ferie: 'Jour férié (fermé)', matin_off: 'Demi-journée : matin libre', apres_midi_off: 'Demi-journée : après-midi libre' }
export const DOW_NAMES = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']

/** Semaine par défaut tant que rien n'est réglé : lundi à vendredi, 8 h à 17 h, pause de 12 h à 13 h. */
export const DEFAULT_WEEK: WorkDay[] = Array.from({ length: 7 }, (_, i) => ({ dow: i + 1, works: i < 5, start: '08:00', end: i < 5 ? '17:00' : '12:00', bstart: i < 5 ? '12:00' : null, bend: i < 5 ? '13:00' : null }))
export const DEFAULT_CAL: WorkCal = { week: DEFAULT_WEEK, holidays: [] }

const at = (d: string) => new Date(`${d}T12:00:00Z`)
const iso = (d: Date) => d.toISOString().slice(0, 10)
export const shift = (d: string, n: number) => iso(new Date(at(d).getTime() + n * 86400000))
export const dowOf = (d: string) => ((at(d).getUTCDay() + 6) % 7) + 1

/** Fête applicable à la date : une date précise l'emporte sur une fête qui revient chaque année. */
export function holidayOf(cal: WorkCal, d: string): Holiday | null {
  const exact = cal.holidays.find((h) => h.day === d)
  if (exact) return exact
  const md = d.slice(5)
  return cal.holidays.filter((h) => h.yearly && h.day.slice(5) === md).sort((a, b) => (a.day < b.day ? 1 : -1))[0] ?? null
}
/** 0 = non travaillé, 0,5 = demi-journée, 1 = journée complète. */
export function fraction(cal: WorkCal, d: string): number {
  const w = cal.week.find((x) => x.dow === dowOf(d))
  if (!w?.works) return 0
  const h = holidayOf(cal, d)
  return !h ? 1 : h.kind === 'ferie' ? 0 : 0.5
}
export const isWorkday = (cal: WorkCal, d: string) => fraction(cal, d) > 0
/** Premier jour travaillé à partir de d (d compris). */
export function nextWorkday(cal: WorkCal, d: string): string { let x = d; for (let i = 0; i < 400; i++) { if (isWorkday(cal, x)) return x; x = shift(x, 1) } return d }
/** Dernier jour travaillé jusqu'à d (d compris). */
export function prevWorkdayOf(cal: WorkCal, d: string): string { let x = d; for (let i = 0; i < 400; i++) { if (isWorkday(cal, x)) return x; x = shift(x, -1) } return d }
/** Ajoute n jours travaillés (n peut être négatif). */
export function addWorkdays(cal: WorkCal, d: string, n: number): string {
  let x = d, k = 0; const step = n < 0 ? -1 : 1
  for (let g = 0; k < Math.abs(n) && g < 3000; g++) { x = shift(x, step); if (isWorkday(cal, x)) k++ }
  return x
}
/** Nombre de jours travaillés entre deux dates (bornes comprises). */
export function workdaysBetween(cal: WorkCal, from: string, to: string): number { let n = 0; for (let x = from; x <= to; x = shift(x, 1)) if (isWorkday(cal, x)) n++; return n }

const mins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0) }
const hhmm = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`
/** Plages horaires travaillées ce jour-là (la demi-journée retire le matin ou l'après-midi, autour de la pause). */
export function slotsOf(cal: WorkCal, d: string): { from: string; to: string }[] {
  const w = cal.week.find((x) => x.dow === dowOf(d))
  if (!w?.works) return []
  const s = mins(w.start), e = mins(w.end)
  const bs = w.bstart ? mins(w.bstart) : null, be = w.bend ? mins(w.bend) : null
  let slots = bs != null && be != null && bs > s && be < e ? [[s, bs], [be, e]] : [[s, e]]
  const k = holidayOf(cal, d)?.kind
  if (k === 'ferie') return []
  if (k === 'matin_off' || k === 'apres_midi_off') {
    const cut = bs != null && be != null && bs > s && be < e ? (bs + be) / 2 : (s + e) / 2
    slots = k === 'matin_off' ? slots.map(([a, b]) => [Math.max(a, cut), b]).filter(([a, b]) => b > a) : slots.map(([a, b]) => [a, Math.min(b, cut)]).filter(([a, b]) => b > a)
  }
  return slots.map(([a, b]) => ({ from: hhmm(a), to: hhmm(b) }))
}
export const hoursOf = (cal: WorkCal, d: string) => slotsOf(cal, d).reduce((n, s) => n + (mins(s.to) - mins(s.from)) / 60, 0)
/** Libellé court : « Férié : Noël », « Demi-journée (après-midi libre) : Veille de Noël », ou « ». */
export function dayNote(cal: WorkCal, d: string): string {
  const h = holidayOf(cal, d)
  if (h) return h.kind === 'ferie' ? `Férié : ${h.label}` : `${h.kind === 'matin_off' ? 'Matin libre' : 'Après-midi libre'} : ${h.label}`
  const w = cal.week.find((x) => x.dow === dowOf(d))
  return w?.works ? '' : 'Jour non travaillé'
}
