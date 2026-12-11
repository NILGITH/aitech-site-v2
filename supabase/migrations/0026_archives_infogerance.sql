-- Statut « Archivé » : après « Traité » ou « Clôturé », plus aucun brouillon ni autre statut possible
alter type public.quote_status add value if not exists 'archived';
alter table public.quotes add column if not exists archived boolean not null default false;
alter table public.infra_tickets add column if not exists archived_at timestamptz;
create or replace function public.quotes_lock_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare rid uuid; closed boolean;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' and new.archived and not old.archived and (to_jsonb(new) - 'archived' - 'updated_at') = (to_jsonb(old) - 'archived' - 'updated_at') then return new; end if;
  rid := coalesce(old.request_id, new.request_id);
  select (status in ('done', 'archived')) into closed from quote_requests where id = rid;
  if coalesce(closed, false) then raise exception 'request_closed'; end if;
  return coalesce(new, old);
end $$;
create or replace function public.quote_items_lock_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare rid uuid; closed boolean; qid uuid := coalesce(old.quote_id, new.quote_id);
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  select request_id into rid from quotes where id = qid;
  select (status in ('done', 'archived')) into closed from quote_requests where id = rid;
  if coalesce(closed, false) then raise exception 'request_closed'; end if;
  return coalesce(new, old);
end $$;
update public.quotes q set archived = true from public.quote_requests r where q.request_id = r.id and r.status in ('done', 'archived') and q.status = 'brouillon';
