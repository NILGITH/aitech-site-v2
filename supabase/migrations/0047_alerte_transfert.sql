-- Alerte « tâche transférée » dans l'espace du destinataire.
alter table public.task_instances add column if not exists transfer_unseen boolean not null default false;

create or replace function public._task_transfer_flag() returns trigger language plpgsql as $$
begin
  if new.transfer_by is not null and (tg_op = 'INSERT' or new.user_id is distinct from old.user_id) then
    new.transfer_unseen := true;
  end if;
  return new;
end $$;
drop trigger if exists task_transfer_flag on public.task_instances;
create trigger task_transfer_flag before insert or update on public.task_instances for each row execute function public._task_transfer_flag();

-- Le destinataire acquitte l'alerte.
create or replace function public.task_transfer_seen() returns void language sql security definer set search_path = public as $$
  update task_instances set transfer_unseen = false where user_id = auth.uid() and transfer_unseen;
$$;
revoke execute on function public.task_transfer_seen() from public, anon;
grant execute on function public.task_transfer_seen() to authenticated;
