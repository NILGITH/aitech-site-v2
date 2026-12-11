import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { phaseOf, type Metric, type Phase, type Poste, type Report, type Task } from './tasks'

/** Phases de relance, tâches du jour et rapport d'une personne (prépare la journée si besoin). */
export async function loadMyDay(db: SupabaseClient, userId: string, postes: Poste[], day: string) {
  if (postes.length) await db.rpc('tasks_ensure_me', { p_day: day })
  const [{ data: phases }, { data: tasks }, { data: late }, { data: report }, { data: metrics }] = await Promise.all([
    db.from('task_phases').select('*').order('phase'),
    db.from('task_instances').select('*').eq('user_id', userId).eq('day', day).order('time_slot', { nullsFirst: false }).order('created_at'),
    db.from('task_instances').select('*').eq('user_id', userId).lt('day', day).gte('day', new Date(new Date(`${day}T12:00:00Z`).getTime() - 14 * 86400000).toISOString().slice(0, 10))
      .neq('status', 'fait').eq('optional', false).or('freq.is.null,freq.neq.quotidien').order('day'),
    db.from('task_reports').select('*').eq('user_id', userId).eq('day', day).maybeSingle(),
    postes.length ? db.from('task_metrics').select('*').in('poste', postes).order('position') : Promise.resolve({ data: [] as Metric[] }),
  ])
  const ph = (phases ?? []) as Phase[]
  return { phases: ph, phase: phaseOf(day, ph), tasks: (tasks ?? []) as Task[], late: (late ?? []) as Task[], report: (report ?? null) as Report | null, metrics: (metrics ?? []) as Metric[] }
}
