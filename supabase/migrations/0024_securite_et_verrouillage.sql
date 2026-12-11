-- Audit de sécurité : fonctions internes retirées de l'API publique
revoke execute on function public._eff_perms(uuid), public._postes(uuid), public._quote_number(text, text), public._tasks_gen(uuid, date), public.protect_admins(), public.invite_after_signup(), public.invite_before_signup(), public.limit_submissions() from public, anon, authenticated;
revoke execute on function public.acc_next_invoice_number(), public.quote_next_number(text, text), public.ai_hit(integer), public.claim_invite(text), public.my_access(), public.my_poste(), public.my_postes(), public.staff_list(), public.task_dg_contacts(), public.task_set_status(uuid, text, text, text), public.tasks_ensure_all(date), public.tasks_ensure_me(date) from public, anon;
grant execute on function public.acc_next_invoice_number(), public.quote_next_number(text, text), public.ai_hit(integer), public.my_access(), public.my_poste(), public.my_postes(), public.staff_list(), public.task_dg_contacts(), public.task_set_status(uuid, text, text, text), public.tasks_ensure_all(date), public.tasks_ensure_me(date) to authenticated;
grant execute on function public.claim_invite(text) to anon, authenticated;
alter function public._first_workday(date) set search_path = public;
alter function public._last_workday(date) set search_path = public;
alter function public._next_due(jsonb) set search_path = public;

-- Un membre ne peut plus s'attribuer lui-même un poste (les postes donnent des droits)
create or replace function public.protect_admins() returns trigger language plpgsql security definer set search_path = public as $$
declare super uuid := (select id from roles where name = 'Super administrateur'); removing boolean;
begin
  if tg_op = 'UPDATE' then
    if new.user_id = auth.uid() and (new.role_id is distinct from old.role_id or new.active is distinct from old.active) then raise exception 'self_change'; end if;
    if new.user_id = auth.uid() and not public.has_perm('utilisateurs') and (new.poste is distinct from old.poste or new.postes is distinct from old.postes or new.email is distinct from old.email) then raise exception 'self_change'; end if;
    removing := new.role_id is distinct from super or not new.active;
  else
    if old.user_id = auth.uid() then raise exception 'self_change'; end if;
    removing := true;
  end if;
  if removing and old.role_id = super and old.active and (select count(*) from admins where role_id = super and active and user_id <> old.user_id) = 0 then
    raise exception 'last_super';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

-- Index des clés étrangères
create index if not exists acc_expenses_account_idx on public.acc_expenses (account_id);
create index if not exists acc_invoices_quote_idx on public.acc_invoices (quote_id);
create index if not exists acc_payments_account_idx on public.acc_payments (account_id);
create index if not exists admins_role_idx on public.admins (role_id);
create index if not exists event_registrations_event_idx on public.event_registrations (event_id);
create index if not exists hr_leaves_employee_idx on public.hr_leaves (employee_id);
create index if not exists order_items_order_idx on public.order_items (order_id);
create index if not exists order_items_product_idx on public.order_items (product_id);
create index if not exists social_posts_owner_idx on public.social_posts (owner);
create index if not exists staff_invites_role_idx on public.staff_invites (role_id);
create index if not exists task_instances_template_idx on public.task_instances (template_id);
create index if not exists training_enrollments_training_idx on public.training_enrollments (training_id);
create index if not exists training_modules_training_idx on public.training_modules (training_id);

-- Devis et proformas verrouillés quand la demande est « Traitée » (personnel connecté seulement)
create or replace function public.quotes_lock_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare rid uuid; closed boolean;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  rid := coalesce(old.request_id, new.request_id);
  select (status = 'done') into closed from quote_requests where id = rid;
  if coalesce(closed, false) then raise exception 'request_closed'; end if;
  return coalesce(new, old);
end $$;
create or replace function public.quote_items_lock_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare rid uuid; closed boolean; qid uuid := coalesce(old.quote_id, new.quote_id);
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  select request_id into rid from quotes where id = qid;
  select (status = 'done') into closed from quote_requests where id = rid;
  if coalesce(closed, false) then raise exception 'request_closed'; end if;
  return coalesce(new, old);
end $$;
revoke execute on function public.quotes_lock_guard(), public.quote_items_lock_guard() from public, anon, authenticated;
drop trigger if exists quotes_lock on public.quotes;
create trigger quotes_lock before update or delete on public.quotes for each row execute function public.quotes_lock_guard();
drop trigger if exists quote_items_lock on public.quote_items;
create trigger quote_items_lock before insert or update or delete on public.quote_items for each row execute function public.quote_items_lock_guard();
