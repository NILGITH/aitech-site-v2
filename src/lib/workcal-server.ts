import { cache } from 'react'
import { sessionClient } from '@/lib/supabase'
import { DEFAULT_CAL, type Holiday, type WorkCal, type WorkDay } from '@/lib/workcal'

const t5 = (v: unknown) => (typeof v === 'string' ? v.slice(0, 5) : '')

/** Calendrier de travail de l'entreprise (lu une fois par requête). Valeurs par défaut si la base n'est pas joignable. */
export const getWorkCal = cache(async (): Promise<WorkCal> => {
  const db = await sessionClient()
  if (!db) return DEFAULT_CAL
  const [{ data: w }, { data: h }] = await Promise.all([
    db.from('work_week').select('dow, works, start_time, end_time, break_start, break_end').order('dow'),
    db.from('work_holidays').select('id, day, label, kind, yearly').order('day'),
  ])
  if (!w || w.length < 7) return { ...DEFAULT_CAL, holidays: (h ?? []) as Holiday[] }
  const week: WorkDay[] = w.map((r) => ({ dow: r.dow as number, works: !!r.works, start: t5(r.start_time), end: t5(r.end_time), bstart: r.break_start ? t5(r.break_start) : null, bend: r.break_end ? t5(r.break_end) : null }))
  return { week, holidays: (h ?? []) as Holiday[] }
})
