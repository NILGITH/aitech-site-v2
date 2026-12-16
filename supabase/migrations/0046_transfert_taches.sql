-- Transférer une tâche à un autre membre de l'équipe.
alter table public.task_instances
  add column if not exists transferred_to uuid references auth.users(id) on delete set null,
  add column if not exists transfer_by text,
  add column if not exists transfer_note text;

-- Membres à qui l'on peut confier une tâche (actifs, avec un poste), sans la personne connectée.
create or replace function public.task_team_list() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('user_id', a.user_id, 'name', coalesce(nullif(a.full_name, ''), a.email, 'Membre'), 'postes', _postes(a.user_id)) order by coalesce(nullif(a.full_name, ''), a.email)), '[]'::jsonb)
  from admins a
  where auth.uid() is not null and exists (select 1 from admins me where me.user_id = auth.uid() and me.active)
    and a.active and a.user_id <> auth.uid() and cardinality(_postes(a.user_id)) > 0
$$;

create or replace function public.task_transfer(p_id uuid, p_to uuid, p_note text) returns text language plpgsql security definer set search_path = public as $$
declare t task_instances%rowtype; me text; n text := nullif(left(trim(coalesce(p_note, '')), 400), '');
begin
  if auth.uid() is null then raise exception 'forbidden'; end if;
  select * into t from task_instances where id = p_id;
  if t.id is null or (t.user_id <> auth.uid() and not has_perm('taches_equipe')) then raise exception 'forbidden'; end if;
  if t.status = 'fait' then return 'fait'; end if;
  if t.ticket_id is not null then return 'ticket'; end if;
  if p_to is null or p_to = t.user_id or not exists (select 1 from admins where user_id = p_to and active) then return 'membre'; end if;
  select coalesce(nullif(full_name, ''), email, 'Un membre') into me from admins where user_id = auth.uid();
  if t.template_id is not null then
    -- Tâche récurrente : copie pour le destinataire ; l'originale reste (sans être régénérée) mais disparaît de la journée.
    with c as (
      insert into task_instances (user_id, day, source, freq, time_slot, title, detail, deliverable, tool, due, priority, project_id, created_by, transfer_by, transfer_note)
      values (p_to, t.day, 'dg', 'ponctuelle', t.time_slot, t.title, t.detail, t.deliverable, t.tool, t.due, t.priority, t.project_id, auth.uid(), me, n)
      returning id)
    insert into task_steps (task_id, position, label)
      select c.id, s.position, s.label from c cross join task_steps s where s.task_id = t.id;
    update task_instances set transferred_to = p_to, transfer_by = me where id = t.id;
  else
    update task_instances set user_id = p_to, source = 'dg', transfer_by = me, transfer_note = n, created_by = coalesce(created_by, auth.uid()) where id = t.id;
  end if;
  return 'ok';
end $$;
revoke execute on function public.task_team_list(), public.task_transfer(uuid, uuid, text) from public, anon;
grant execute on function public.task_team_list(), public.task_transfer(uuid, uuid, text) to authenticated;
