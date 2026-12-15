-- Replanifier une tâche : changer son jour de réalisation et son échéance (ses propres tâches, ou toutes pour la gestion d'équipe).
create or replace function public.task_reschedule(p_id uuid, p_day date, p_due date) returns boolean
language plpgsql security definer set search_path = public as $$
declare t task_instances%rowtype;
begin
  if auth.uid() is null then raise exception 'forbidden'; end if;
  select * into t from task_instances where id = p_id;
  if t.id is null or (t.user_id <> auth.uid() and not has_perm('taches_equipe')) then raise exception 'forbidden'; end if;
  if coalesce(t.freq, '') = 'quotidien' then raise exception 'recurrente'; end if;
  if p_day is null or p_day < current_date or p_day > current_date + 400 then raise exception 'date'; end if;
  update task_instances set day = p_day, due = case when p_due is null then due when p_due < p_day then p_day else p_due end where id = p_id;
  return true;
end $$;
revoke execute on function public.task_reschedule(uuid, date, date) from public, anon;
grant execute on function public.task_reschedule(uuid, date, date) to authenticated;
