-- Tâches de projet : la tâche est planifiée à sa date de début, à défaut à son échéance (jamais dans le passé).
create or replace function public.project_add_tasks(p_project uuid, p_tasks jsonb)
 returns integer language plpgsql security definer set search_path to 'public' as $function$
declare pr dev_projects%rowtype; t jsonb; n int := 0; who uuid; s date; e date; ttl text; boss boolean;
begin
  if auth.uid() is null or not _proj_can() then raise exception 'forbidden'; end if;
  select * into pr from dev_projects where id = p_project;
  if pr.id is null or not _proj_visible(p_project) then raise exception 'forbidden'; end if;
  boss := _proj_staff() or pr.owner = auth.uid();
  if jsonb_typeof(p_tasks) <> 'array' or jsonb_array_length(p_tasks) > 300 then raise exception 'invalid'; end if;
  for t in select * from jsonb_array_elements(p_tasks) loop
    ttl := left(trim(coalesce(t->>'title', '')), 160);
    if ttl = '' then continue; end if;
    who := auth.uid();
    if boss and nullif(t->>'assignee', '') is not null and exists (select 1 from admins where user_id = (t->>'assignee')::uuid and active) then who := (t->>'assignee')::uuid; end if;
    s := nullif(t->>'starts', '')::date; e := nullif(t->>'due', '')::date;
    if e is not null and s is not null and e < s then e := s; end if;
    insert into task_instances (user_id, day, source, freq, title, detail, due, deliverable, project_id, ref_type, ref_id, created_by)
    values (who, _task_day(greatest(coalesce(s, e, current_date), current_date)), 'dg', 'ponctuelle', left(pr.name || ' · ' || ttl, 200),
      left('Projet : ' || pr.name || coalesce(' (' || pr.client || ')', '') || coalesce(E'\n' || nullif(t->>'detail', ''), '') || coalesce(E'\nDébut prévu : ' || to_char(s, 'DD/MM/YYYY'), ''), 900),
      coalesce(e, s), left(nullif(t->>'deliverable', ''), 300), p_project, 'projet', p_project, auth.uid());
    n := n + 1;
  end loop;
  return n;
end $function$;

-- Tâches déjà créées depuis des e-mails ou des projets : replacées à leur date (échéance à venir), sauf si elles sont terminées.
update public.task_instances
   set day = public._task_day(due)
 where ref_type in ('mail', 'projet') and status <> 'fait' and due is not null and due > current_date and day <= current_date;
