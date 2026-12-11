-- Infogérance : assignation automatique (10 min), tâches dans l'espace du technicien, marque des entreprises, OTP multi-canal.
alter table public.infra_clients add column if not exists welcome text, add column if not exists accent text, add column if not exists hours text, add column if not exists help_text text;
alter table public.infra_tickets add column if not exists auto_assigned_at timestamptz;
alter table public.task_instances add column if not exists priority text, add column if not exists ticket_id uuid references public.infra_tickets(id) on delete cascade;
create index if not exists task_instances_ticket on public.task_instances (ticket_id) where ticket_id is not null;

create table if not exists public.infra_assignees (
  ticket_id uuid not null references public.infra_tickets(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (ticket_id, user_id)
);
alter table public.infra_assignees enable row level security;
create policy "infra_assignees lecture" on public.infra_assignees for select to authenticated using (user_id = auth.uid() or has_perm('infogerance_admin'));

create table if not exists public.infra_outbox (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.infra_tickets(id) on delete cascade,
  user_id uuid not null,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
alter table public.infra_outbox enable row level security;

-- Les techniciens du groupe « maintenance » voient et traitent les tickets qui leur sont confiés automatiquement.
create policy "infra_tickets lecture groupe" on public.infra_tickets for select to authenticated using (has_perm('infogerance') and exists (select 1 from public.infra_assignees a where a.ticket_id = id and a.user_id = auth.uid()));
create policy "infra_tickets modification groupe" on public.infra_tickets for update to authenticated using (has_perm('infogerance') and exists (select 1 from public.infra_assignees a where a.ticket_id = id and a.user_id = auth.uid())) with check (has_perm('infogerance') and exists (select 1 from public.infra_assignees a where a.ticket_id = id and a.user_id = auth.uid()));
create policy "infra_events lecture groupe" on public.infra_events for select to authenticated using (has_perm('infogerance') and exists (select 1 from public.infra_assignees a where a.ticket_id = infra_events.ticket_id and a.user_id = auth.uid()));
create policy "infra_events ajout groupe" on public.infra_events for insert to authenticated with check (side = 'equipe' and has_perm('infogerance') and exists (select 1 from public.infra_assignees a where a.ticket_id = infra_events.ticket_id and a.user_id = auth.uid()));

-- Tâches : une tâche par technicien concerné, avec la priorité du ticket ; terminée à la résolution.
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
  delete from task_instances where ticket_id = p_ticket and status <> 'fait' and not (user_id = any(who));
  insert into task_instances (user_id, day, source, freq, title, detail, due, priority, ticket_id, deliverable)
  select u, current_date, 'dg', 'ponctuelle', 'Ticket ' || t.number || ' · ' || t.subject,
    initcap(t.kind) || ' · priorité ' || t.priority || E'\n' || left(t.description, 600), current_date, t.priority, p_ticket, 'Ticket traité et clôturé'
  from unnest(who) u where not exists (select 1 from task_instances i where i.ticket_id = p_ticket and i.user_id = u);
end $$;
create or replace function public.infra_sync_tasks(p_ticket uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not (has_perm('infogerance') or has_perm('infogerance_admin')) then raise exception 'forbidden'; end if;
  perform _infra_sync_tasks(p_ticket);
end $$;

-- Premier technicien du groupe qui agit : il prend le ticket, les autres en sont retirés.
create or replace function public.infra_claim(p_ticket uuid) returns boolean language plpgsql security definer set search_path = public as $$
declare me text;
begin
  if not exists (select 1 from infra_assignees where ticket_id = p_ticket and user_id = auth.uid()) then return false; end if;
  update infra_tickets set assigned_to = auth.uid(), assigned_at = now(), updated_at = now() where id = p_ticket and assigned_to is null;
  if not found then return false; end if;
  select coalesce(full_name, email) into me from admins where user_id = auth.uid();
  insert into infra_events (ticket_id, kind, side, author, body, internal) values (p_ticket, 'assignation', 'equipe', 'Équipe', 'Pris en charge par ' || coalesce(me, 'un technicien'), true);
  perform _infra_sync_tasks(p_ticket);
  return true;
end $$;

-- Sans assignation sous 10 minutes : tous les techniciens du profil maintenance sont assignés.
create or replace function public.infra_auto_assign() returns integer language plpgsql security definer set search_path = public, extensions as $$
declare r record; n integer := 0;
begin
  for r in select id from infra_tickets where status = 'ouvert' and assigned_to is null and archived_at is null and auto_assigned_at is null and created_at <= now() - interval '10 minutes' loop
    insert into infra_assignees (ticket_id, user_id)
      select r.id, a.user_id from admins a where a.active and 'technicien' = any(coalesce(public._postes(a.user_id), '{}'::text[])) on conflict do nothing;
    if not exists (select 1 from infra_assignees where ticket_id = r.id) then continue; end if;
    update infra_tickets set status = 'assigne', auto_assigned_at = now(), assigned_at = now(), updated_at = now() where id = r.id;
    insert into infra_events (ticket_id, kind, side, author, body, internal) values (r.id, 'assignation', 'equipe', 'Système', 'Aucune assignation sous 10 minutes : ticket confié automatiquement à toute l’équipe maintenance. Le premier technicien qui répond le prend en charge.', true);
    insert into infra_outbox (ticket_id, user_id) select r.id, user_id from infra_assignees where ticket_id = r.id;
    perform _infra_sync_tasks(r.id);
    n := n + 1;
  end loop;
  if exists (select 1 from infra_outbox where sent_at is null) then
    begin
      perform net.http_post(url := 'https://aitech-site-v2-rho.vercel.app/api/infra/flush', headers := '{"Content-Type":"application/json"}'::jsonb, body := '{}'::jsonb);
    exception when others then null;
    end;
  end if;
  return n;
end $$;
revoke execute on function public._infra_sync_tasks(uuid), public.infra_auto_assign() from public, anon, authenticated;
revoke execute on function public.infra_sync_tasks(uuid), public.infra_claim(uuid) from public, anon;
grant execute on function public.infra_sync_tasks(uuid), public.infra_claim(uuid) to authenticated;

-- Notifications en attente (lues par le serveur du site, une seule fois).
create or replace function public.infra_outbox_take(p_token text) returns jsonb language plpgsql security definer set search_path = public as $$
declare res jsonb;
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  with o as (update infra_outbox set sent_at = now() where sent_at is null returning ticket_id, user_id)
  select coalesce(jsonb_agg(jsonb_build_object('ticket_id', t.id, 'number', t.number, 'subject', t.subject, 'kind', t.kind, 'priority', t.priority, 'requester', t.requester_name, 'phone', t.requester_phone,
    'client', (select c.name from infra_clients c where c.id = t.client_id), 'tech', jsonb_build_object('name', coalesce(a.full_name, a.email), 'email', a.email, 'phone', a.phone))), '[]'::jsonb)
  into res from o join infra_tickets t on t.id = o.ticket_id join admins a on a.user_id = o.user_id;
  return res;
end $$;
revoke execute on function public.infra_outbox_take(text) from public;
grant execute on function public.infra_outbox_take(text) to anon, authenticated;

-- Marque d'une entreprise sur sa page de connexion
create or replace function public.infra_client_brand(p_token text, p_slug text) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  return (select jsonb_build_object('name', c.name, 'logo_url', c.logo_url, 'welcome', c.welcome, 'accent', c.accent, 'hours', c.hours, 'help_text', c.help_text) from infra_clients c where c.slug = p_slug and c.active);
end $$;
revoke execute on function public.infra_client_brand(text, text) from public;
grant execute on function public.infra_client_brand(text, text) to anon, authenticated;

create or replace function public.infra_session_get(p_token text, p_session text) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare s infra_sessions; c infra_clients;
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  s := _infra_sess(p_session);
  if s.token_hash is null then return null; end if;
  if s.client_id is not null then select * into c from infra_clients where id = s.client_id; end if;
  return jsonb_build_object('name', s.name, 'phone', s.phone, 'email', s.email, 'client', case when c.id is null then null else jsonb_build_object('id', c.id, 'name', c.name, 'slug', c.slug, 'logo_url', c.logo_url, 'accent', c.accent, 'welcome', c.welcome, 'hours', c.hours, 'help_text', c.help_text) end);
end $$;

-- Le code part sur tous les canaux connus du contact (WhatsApp et e-mail), pas seulement celui saisi.
create or replace function public.infra_otp_request(p_token text, p_slug text, p_target text) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare t text := lower(trim(coalesce(p_target, ''))); ch text; cl infra_clients%rowtype; ct infra_contacts%rowtype; code text; b bytea; ph text; em text;
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  ch := case when t like '%@%' then 'email' else 'whatsapp' end;
  if ch = 'whatsapp' then t := _norm_phone(t); end if;
  if ch = 'whatsapp' and length(t) < 8 then return jsonb_build_object('ok', false, 'error', 'invalide'); end if;
  if ch = 'email' and t !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('ok', false, 'error', 'invalide'); end if;
  if (select count(*) from infra_otp where target = t and created_at > now() - interval '1 hour') >= 5 then return jsonb_build_object('ok', false, 'error', 'trop'); end if;
  if coalesce(p_slug, '') <> '' then
    select * into cl from infra_clients where slug = p_slug and active;
    if cl.id is null then return jsonb_build_object('ok', true, 'sent', false); end if;
    select * into ct from infra_contacts c where c.client_id = cl.id and c.active and ((ch = 'email' and lower(c.email) = t) or (ch = 'whatsapp' and _norm_phone(c.phone) = t)) limit 1;
    if ct.id is null then return jsonb_build_object('ok', true, 'sent', false); end if;
    ph := nullif(_norm_phone(ct.phone), ''); em := nullif(lower(ct.email), '');
  else
    if ch <> 'whatsapp' then return jsonb_build_object('ok', false, 'error', 'telephone'); end if;
    ph := t;
  end if;
  b := extensions.gen_random_bytes(4);
  code := lpad((((get_byte(b, 0)::bigint << 24) + (get_byte(b, 1) << 16) + (get_byte(b, 2) << 8) + get_byte(b, 3)) % 1000000)::text, 6, '0');
  insert into infra_otp (target, client_id, code_hash, expires_at) values (t, cl.id, encode(extensions.digest(code || ':' || t, 'sha256'), 'hex'), now() + interval '10 minutes');
  delete from infra_otp where created_at < now() - interval '2 days';
  return jsonb_build_object('ok', true, 'sent', true, 'code', code, 'channel', ch, 'target', t, 'name', ct.name, 'phone', ph, 'email', em);
end $$;

create extension if not exists pg_net;
create extension if not exists pg_cron;
select cron.schedule('infra-auto-assign', '* * * * *', 'select public.infra_auto_assign()');
