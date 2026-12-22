'use server'
import { revalidatePath } from 'next/cache'
import { can, getAccess } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import type { FormState } from '@/app/actions'

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))

async function ctx() {
  const a = await getAccess()
  if (!a || !can(a, 'parametres.calendrier')) return null
  const db = await sessionClient()
  return db ? db : null
}
function refresh() { revalidatePath('/admin', 'layout'); revalidatePath('/equipe', 'layout') }

/** Enregistre les jours et horaires de travail de la semaine. */
export async function saveWorkWeek(_: FormState, f: FormData): Promise<FormState> {
  const db = await ctx()
  if (!db) return { ok: false, message: 'Action non autorisée.' }
  const rows = []
  for (let d = 1; d <= 7; d++) {
    const works = f.get(`works_${d}`) === 'on'
    const start = str(f, `start_${d}`), end = str(f, `end_${d}`), bs = str(f, `bs_${d}`), be = str(f, `be_${d}`)
    if (!TIME.test(start) || !TIME.test(end)) return { ok: false, message: 'Renseignez une heure d’arrivée et de départ valide pour chaque jour.' }
    if (mins(end) <= mins(start)) return { ok: false, message: 'Le départ doit être après l’arrivée.' }
    if ((bs && !be) || (!bs && be)) return { ok: false, message: 'Pour la pause, renseignez le début et la fin (ou laissez les deux vides).' }
    if (bs && (!TIME.test(bs) || !TIME.test(be) || mins(bs) <= mins(start) || mins(be) <= mins(bs) || mins(be) >= mins(end))) return { ok: false, message: 'La pause doit se placer entre l’arrivée et le départ.' }
    rows.push({ dow: d, works, start_time: start, end_time: end, break_start: bs || null, break_end: be || null })
  }
  if (!rows.some((r) => r.works)) return { ok: false, message: 'Au moins un jour de la semaine doit être travaillé.' }
  const { error } = await db.from('work_week').upsert(rows, { onConflict: 'dow' })
  if (error) return { ok: false, message: 'Les horaires n’ont pas pu être enregistrés.' }
  refresh()
  return { ok: true, message: 'Jours et horaires enregistrés. Les tâches et les échéances à venir en tiennent compte.' }
}

/** Ajoute un jour férié ou une demi-journée. */
export async function addHoliday(_: FormState, f: FormData): Promise<FormState> {
  const db = await ctx()
  if (!db) return { ok: false, message: 'Action non autorisée.' }
  const day = str(f, 'day'), label = str(f, 'label').slice(0, 80), kind = str(f, 'kind')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) return { ok: false, message: 'Choisissez une date.' }
  if (!label) return { ok: false, message: 'Donnez un nom à ce jour (ex. : Tabaski).' }
  if (!['ferie', 'matin_off', 'apres_midi_off'].includes(kind)) return { ok: false, message: 'Choisissez le type de jour.' }
  const { error } = await db.from('work_holidays').insert({ day, label, kind, yearly: f.get('yearly') === 'on' })
  if (error) return { ok: false, message: error.code === '23505' ? 'Cette date est déjà enregistrée : supprimez-la d’abord pour la modifier.' : 'Le jour n’a pas pu être ajouté.' }
  refresh()
  return { ok: true, message: 'Jour ajouté au calendrier.' }
}

export async function deleteHoliday(f: FormData): Promise<void> {
  const db = await ctx()
  const id = str(f, 'id')
  if (!db || !/^[0-9a-f-]{36}$/i.test(id)) return
  await db.from('work_holidays').delete().eq('id', id)
  refresh()
}
