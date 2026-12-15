-- Conversion manuelle d'un ticket en tâche (date de réalisation, échéance, personne).
alter table public.task_instances add column if not exists manual boolean not null default false;

-- La synchro automatique ne supprime plus les tâches créées à la main.
create or replace function public._infra_sync_tasks(p_ticket uuid) returns void language plpgsql security definer set search_path = public as $$
declare t infra_tickets; who uuid[];
begin
  select * into t from infra_tickets where id = p_ticket;
  if t.id is null then return; end if;
  if t.status in ('resolu', 'cloture') or t.archived_at is not null then
    update task_instances set status = 'fait', done_at = coalesce(done_at, now()) where ticket_id = p_ticket and status <> 'fait';
    return;
  end if;
  if t.assigned_to is not null then delete from infra_assignees where ticket_id = p_ticket and user_id <> t.assigned_to; end if;
  select array(select u from (select t.assigned_to as u union select user_id from infra_assignees where ticket_id = p_ticket) x where u is not null) into who;
  delete from task_instances where ticket_id = p_ticket and status <> 'fait' and not manual and not (user_id = any(who));
  insert into task_instances (user_id, day, source, freq, title, detail, due, priority, ticket_id, deliverable)
  select u, current_date, 'dg', 'ponctuelle', 'Ticket ' || t.number || ' · ' || t.subject,
    initcap(t.kind) || ' · priorité ' || t.priority || E'\n' || left(t.description, 600), current_date, t.priority, p_ticket, 'Ticket traité et clôturé'
  from unnest(who) u where not exists (select 1 from task_instances i where i.ticket_id = p_ticket and i.user_id = u);
end $$;

create or replace function public.infra_ticket_task(p_ticket uuid, p_user uuid, p_day date, p_due date) returns text language plpgsql security definer set search_path = public as $$
declare t infra_tickets; who uuid := coalesce(p_user, auth.uid()); d date; v date;
begin
  if not (has_perm('infogerance') or has_perm('infogerance_admin')) then raise exception 'forbidden'; end if;
  if who <> auth.uid() and not has_perm('infogerance_admin') then raise exception 'forbidden'; end if;
  if not exists (select 1 from admins where user_id = who) then return 'personne'; end if;
  select * into t from infra_tickets where id = p_ticket;
  if t.id is null then return 'ticket'; end if;
  if t.status in ('resolu', 'cloture') or t.archived_at is not null then return 'clos'; end if;
  d := greatest(coalesce(p_day, current_date), current_date);
  if d > current_date + 400 then return 'date'; end if;
  v := greatest(coalesce(p_due, d), d);
  if exists (select 1 from task_instances where ticket_id = p_ticket and user_id = who and status <> 'fait') then
    update task_instances set day = d, due = v, manual = true where ticket_id = p_ticket and user_id = who and status <> 'fait';
    return 'maj';
  end if;
  insert into task_instances (user_id, day, source, freq, title, detail, due, priority, ticket_id, deliverable, manual)
  values (who, d, 'dg', 'ponctuelle', 'Ticket ' || t.number || ' · ' || t.subject,
    initcap(t.kind) || ' · priorité ' || t.priority || E'\n' || left(t.description, 600), v, t.priority, p_ticket, 'Ticket traité et clôturé', true);
  return 'ok';
end $$;
grant execute on function public.infra_ticket_task(uuid, uuid, date, date) to authenticated;
