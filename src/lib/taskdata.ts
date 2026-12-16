import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { phaseOf, type Metric, type Phase, type Poste, type Report, type Step, type Task } from './tasks'

/** Ajoute les sous-tâches aux tâches (sans erreur si la table n'existe pas encore). */
export async function attachSteps(db: SupabaseClient, tasks: Task[]): Promise<Task[]> {
  if (!tasks.length) return tasks
  const { data } = await db.from('task_steps').select('id, task_id, position, label, done').in('task_id', tasks.map((t) => t.id)).order('position')
  const by = new Map<string, Step[]>()
  for (const s of (data ?? []) as Step[]) by.set(s.task_id, [...(by.get(s.task_id) ?? []), s])
  return tasks.map((t) => ({ ...t, steps: by.get(t.id) ?? [] }))
}

/** Phases de relance, tâches du jour et rapport d'une personne (prépare la journée si besoin). */
export async function loadMyDay(db: SupabaseClient, userId: string, postes: Poste[], day: string) {
  if (postes.length) await db.rpc('tasks_ensure_me', { p_day: day })
  const [{ data: phases }, { data: tasks }, { data: late }, { data: report }, { data: metrics }] = await Promise.all([
    db.from('task_phases').select('*').order('phase'),
    db.from('task_instances').select('*').is('transferred_to', null).eq('user_id', userId).eq('day', day).order('time_slot', { nullsFirst: false }).order('created_at'),
    db.from('task_instances').select('*').is('transferred_to', null).eq('user_id', userId).lt('day', day).gte('day', new Date(new Date(`${day}T12:00:00Z`).getTime() - 14 * 86400000).toISOString().slice(0, 10))
      .neq('status', 'fait').eq('optional', false).or('freq.is.null,freq.neq.quotidien').order('day'),
    db.from('task_reports').select('*').eq('user_id', userId).eq('day', day).maybeSingle(),
    postes.length ? db.from('task_metrics').select('*').in('poste', postes).order('position') : Promise.resolve({ data: [] as Metric[] }),
  ])
  const ph = (phases ?? []) as Phase[]
  return { phases: ph, phase: phaseOf(day, ph), tasks: await attachSteps(db, (tasks ?? []) as Task[]), late: await attachSteps(db, (late ?? []) as Task[]), report: (report ?? null) as Report | null, metrics: (metrics ?? []) as Metric[] }
}
