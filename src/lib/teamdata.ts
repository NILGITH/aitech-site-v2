import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { isPoste, type Metric, type Poste, type Report, type Task } from './tasks'

export type Member = { user_id: string; full_name: string | null; email: string | null; phone: string | null; poste: Poste; postes: Poste[]; active: boolean; role: string | null }

/** Les membres de l'équipe qui ont un poste (réglage individuel, sinon celui du profil). */
export async function loadMembers(db: SupabaseClient): Promise<{ members: Member[]; all: (Omit<Member, 'poste' | 'postes'> & { poste: string | null; postes: string[]; own: string[] })[] }> {
  const { data } = await db.from('admins').select('user_id, full_name, email, phone, poste, postes, active, roles(name, poste)').order('created_at')
  const all = ((data ?? []) as unknown as { user_id: string; full_name: string | null; email: string | null; phone: string | null; poste: string | null; postes: string[] | null; active: boolean; roles: { name: string; poste: string | null } | null }[]).map((r) => ({
    user_id: r.user_id, full_name: r.full_name, email: r.email, phone: r.phone, active: r.active, role: r.roles?.name ?? null, own: (r.postes && r.postes.length ? r.postes : r.poste ? [r.poste] : []), postes: (r.postes && r.postes.length ? r.postes : [r.poste ?? r.roles?.poste].filter(Boolean) as string[]), poste: (r.postes && r.postes.length ? r.postes[0] : r.poste ?? r.roles?.poste ?? null),
  }))
  const members = all.filter((m) => m.active && isPoste(m.poste)).map((m) => ({ ...m, poste: m.poste as Poste, postes: m.postes.filter(isPoste) as Poste[] }))
  return { members, all }
}

export async function loadTeamDay(db: SupabaseClient, day: string) {
  await db.rpc('tasks_ensure_all', { p_day: day })
  const from = new Date(new Date(`${day}T12:00:00Z`).getTime() - 14 * 86400000).toISOString().slice(0, 10)
  const wk = new Date(new Date(`${day}T12:00:00Z`).getTime() - 6 * 86400000).toISOString().slice(0, 10)
  const [{ data: phases }, { data: tasks }, { data: late }, { data: reports }, { data: metrics }, { data: relances }, { data: weekReports }] = await Promise.all([
    db.from('task_phases').select('*').order('phase'),
    db.from('task_instances').select('*').is('transferred_to', null).eq('day', day),
    db.from('task_instances').select('*').is('transferred_to', null).lt('day', day).gte('day', from).neq('status', 'fait').eq('optional', false).or('freq.is.null,freq.neq.quotidien'),
    db.from('task_reports').select('*').eq('day', day),
    db.from('task_metrics').select('*').order('position'),
    db.from('task_relances').select('user_id, kind, sent_at').eq('day', day).order('sent_at', { ascending: false }),
    db.from('task_reports').select('user_id, day, opportunity').gte('day', wk).lte('day', day),
  ])
  return {
    phases: (phases ?? []) as import('./tasks').Phase[], tasks: (tasks ?? []) as Task[], late: (late ?? []) as Task[], reports: (reports ?? []) as Report[],
    metrics: (metrics ?? []) as Metric[], relances: (relances ?? []) as { user_id: string; kind: string; sent_at: string }[],
    weekReports: (weekReports ?? []) as { user_id: string; day: string; opportunity: string | null }[],
  }
}
