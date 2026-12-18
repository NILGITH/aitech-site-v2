-- 0064 : rattrapage — remet dans le dépôt ce qui avait été appliqué directement en base (0031, 0032 et ajustements infogérance).
-- Contrôlé le 18/12/2026 en comparant la base de développement à un rejeu complet des migrations 0001-0063.
-- Rejouable sans risque (create or replace / if not exists). À appliquer sur tout nouveau projet Supabase.

alter table public.infra_clients add column if not exists archived_at timestamptz;

create table if not exists public.infra_security_log (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.infra_clients(id) on delete cascade,
  kind text not null,
  target text,
  ip text,
  at timestamptz not null default now()
);
create index if not exists infra_security_log_at_idx on public.infra_security_log (at desc);
alter table public.infra_security_log enable row level security;
drop policy if exists "infra_security_log lecture" on public.infra_security_log;
create policy "infra_security_log lecture" on public.infra_security_log for select to authenticated using (has_perm('infogerance_admin'::text));

CREATE OR REPLACE FUNCTION public._infra_dom(p_domain text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  select split_part(split_part(lower(regexp_replace(trim(coalesce(p_domain, '')), '^(@|https?://|www\.)+', '')), '/', 1), ' ', 1)
$function$;

CREATE OR REPLACE FUNCTION public._infra_email_on_domain(p_domain text, p_email text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  select _infra_dom(p_domain) <> '' and (split_part(lower(p_email), '@', 2) = _infra_dom(p_domain) or right(split_part(lower(p_email), '@', 2), length(_infra_dom(p_domain)) + 1) = '.' || _infra_dom(p_domain))
$function$;

CREATE OR REPLACE FUNCTION public._infra_run_recurrence(p_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r infra_recurrences%rowtype; c infra_clients%rowtype; o infra_options%rowtype; so infra_suboptions%rowtype; tid uuid; num text; per date; nxt date;
begin
  select * into r from infra_recurrences where id = p_id;
  if r.id is null then return null; end if;
  per := r.next_due;
  if r.client_id is not null then select * into c from infra_clients where id = r.client_id; end if;
  if r.option_id is not null then select * into o from infra_options where id = r.option_id; end if;
  if r.suboption_id is not null then select * into so from infra_suboptions where id = r.suboption_id; end if;
  if not exists (select 1 from infra_tickets where recurrence_id = r.id and period = per) then
    num := infra_next_number();
    insert into infra_tickets (number, client_id, requester_name, kind, priority, subject, description, source, option_label, suboption_label, recurrence_id, period, status, assigned_to, assigned_at)
    values (num, r.client_id, 'AITECH · suivi récurrent', r.kind, r.priority, left('Suivi ' || r.frequency || ' · ' || r.title, 200),
      coalesce(nullif(r.description, ''), r.title) || E'\n\nÉchéance : ' || to_char(per, 'DD/MM/YYYY'), 'equipe', o.label, so.label, r.id, per,
      case when r.assigned_to is null then 'ouvert' else 'assigne' end, r.assigned_to, case when r.assigned_to is null then null else now() end)
    returning id into tid;
    insert into infra_events (ticket_id, kind, side, author, body) values (tid, 'creation', 'equipe', 'AITECH', 'Intervention récurrente planifiée (' || r.frequency || ') du ' || to_char(per, 'DD/MM/YYYY'));
    if r.assigned_to is not null then
      insert into infra_assignees (ticket_id, user_id) values (tid, r.assigned_to) on conflict do nothing;
      insert into infra_outbox (ticket_id, user_id) values (tid, r.assigned_to);
    end if;
    perform _infra_sync_tasks(tid);
  end if;
  nxt := _infra_next_date(per, r.frequency);
  while nxt <= current_date loop nxt := _infra_next_date(nxt, r.frequency); end loop;
  update infra_recurrences set next_due = nxt, last_run = current_date where id = r.id;
  return tid;
end $function$;

CREATE OR REPLACE FUNCTION public.infra_client_brand(p_token text, p_slug text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  return (select jsonb_build_object('name', c.name, 'logo_url', c.logo_url, 'welcome', c.welcome, 'accent', c.accent, 'hours', c.hours, 'help_text', c.help_text, 'domain', nullif(_infra_dom(c.domain), '')) from infra_clients c where c.slug = p_slug and c.active);
end $function$;

CREATE OR REPLACE FUNCTION public.infra_client_delete(p_client uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n int;
begin
  if not public.has_perm('infogerance_admin') then raise exception 'forbidden'; end if;
  select count(*) into n from infra_tickets where client_id = p_client;
  if n > 0 then return jsonb_build_object('ok', false, 'error', 'tickets', 'n', n); end if;
  delete from infra_sessions where client_id = p_client;
  delete from infra_otp where client_id = p_client;
  delete from infra_clients where id = p_client;
  return jsonb_build_object('ok', true);
end $function$;

CREATE OR REPLACE FUNCTION public.infra_client_reset(p_client uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.has_perm('infogerance_admin') then raise exception 'forbidden'; end if;
  delete from infra_sessions where client_id = p_client;
  delete from infra_otp where client_id = p_client;
end $function$;

CREATE OR REPLACE FUNCTION public.infra_security_add(p_token text, p_client uuid, p_kind text, p_target text, p_ip text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n int;
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  insert into infra_security_log (client_id, kind, target, ip) values (p_client, left(coalesce(p_kind, ''), 20), left(coalesce(p_target, ''), 160), left(nullif(p_ip, ''), 60));
  delete from infra_security_log where at < now() - interval '30 days';
  select count(*) into n from infra_security_log
   where at > now() - interval '15 minutes' and kind in ('domaine', 'contact', 'code', 'trop')
     and client_id is not distinct from p_client
     and ((nullif(p_ip, '') is not null and ip = left(p_ip, 60)) or (nullif(p_ip, '') is null and target = left(coalesce(p_target, ''), 160)));
  return jsonb_build_object('n', n);
end $function$;

CREATE OR REPLACE FUNCTION public.infra_otp_request(p_token text, p_slug text, p_target text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare t text := lower(trim(coalesce(p_target, ''))); ch text; cl infra_clients%rowtype; ct infra_contacts%rowtype; code text; b bytea; ph text; em text; nm text;
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  ch := case when t like '%@%' then 'email' else 'whatsapp' end;
  if ch = 'whatsapp' then t := _norm_phone(t); end if;
  if ch = 'whatsapp' and length(t) < 8 then return jsonb_build_object('ok', false, 'error', 'invalide'); end if;
  if ch = 'email' and t !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('ok', false, 'error', 'invalide'); end if;
  if coalesce(p_slug, '') <> '' then
    if ch <> 'email' then return jsonb_build_object('ok', false, 'error', 'email'); end if;
    select * into cl from infra_clients where slug = p_slug and active;
    if cl.id is null then return jsonb_build_object('ok', true, 'sent', false); end if;
    -- Adresse hors de l'entreprise : refus immédiat, aucun code envoyé.
    select * into ct from infra_contacts c where c.client_id = cl.id and c.active and lower(c.email) = t limit 1;
    if _infra_dom(cl.domain) <> '' then
      if not _infra_email_on_domain(cl.domain, t) then return jsonb_build_object('ok', false, 'error', 'domaine', 'client', cl.id, 'target', t); end if;
    elsif ct.id is null then return jsonb_build_object('ok', false, 'error', 'contact', 'client', cl.id, 'target', t); end if;
    if (select count(*) from infra_otp where target = t and created_at > now() - interval '1 hour') >= 5 then return jsonb_build_object('ok', false, 'error', 'trop', 'client', cl.id, 'target', t); end if;
    if (select count(*) from infra_otp where client_id = cl.id and created_at > now() - interval '1 hour') >= 60 then return jsonb_build_object('ok', false, 'error', 'trop', 'client', cl.id, 'target', t); end if;
    ph := null; em := t; nm := coalesce(ct.name, initcap(replace(split_part(t, '@', 1), '.', ' ')));
  else
    if ch <> 'whatsapp' then return jsonb_build_object('ok', false, 'error', 'telephone'); end if;
    if (select count(*) from infra_otp where target = t and created_at > now() - interval '1 hour') >= 5 then return jsonb_build_object('ok', false, 'error', 'trop', 'target', t); end if;
    ph := t; nm := 'client';
  end if;
  b := extensions.gen_random_bytes(4);
  code := lpad((((get_byte(b, 0)::bigint << 24) + (get_byte(b, 1) << 16) + (get_byte(b, 2) << 8) + get_byte(b, 3)) % 1000000)::text, 6, '0');
  insert into infra_otp (target, client_id, code_hash, expires_at) values (t, cl.id, encode(extensions.digest(code || ':' || t, 'sha256'), 'hex'), now() + interval '10 minutes');
  delete from infra_otp where created_at < now() - interval '2 days';
  return jsonb_build_object('ok', true, 'sent', true, 'code', code, 'channel', ch, 'target', t, 'name', nm, 'phone', ph, 'email', em);
end $function$;

CREATE OR REPLACE FUNCTION public.infra_otp_verify(p_token text, p_slug text, p_target text, p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare t text := lower(trim(coalesce(p_target, ''))); ch text; cl infra_clients%rowtype; o infra_otp%rowtype; ct infra_contacts%rowtype; raw text; rep int := 0; sph text; sem text;
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  ch := case when t like '%@%' then 'email' else 'whatsapp' end;
  if ch = 'whatsapp' then t := _norm_phone(t); end if;
  if coalesce(p_slug, '') <> '' then
    if ch <> 'email' then return jsonb_build_object('ok', false); end if;
    select * into cl from infra_clients where slug = p_slug and active;
    if cl.id is null then return jsonb_build_object('ok', false); end if;
  elsif ch <> 'whatsapp' then return jsonb_build_object('ok', false);
  end if;
  select * into o from infra_otp where target = t and client_id is not distinct from cl.id and not used and expires_at > now() order by created_at desc limit 1;
  if o.id is null or o.attempts >= 5 then return jsonb_build_object('ok', false, 'client', cl.id); end if;
  update infra_otp set attempts = attempts + 1 where id = o.id;
  if o.code_hash <> encode(extensions.digest(trim(coalesce(p_code, '')) || ':' || t, 'sha256'), 'hex') then return jsonb_build_object('ok', false, 'client', cl.id, 'locked', o.attempts + 1 >= 5); end if;
  update infra_otp set used = true where id = o.id;
  if cl.id is not null then
    select * into ct from infra_contacts c where c.client_id = cl.id and c.active and lower(c.email) = t limit 1;
    if _infra_dom(cl.domain) <> '' then
      if not _infra_email_on_domain(cl.domain, t) then return jsonb_build_object('ok', false, 'client', cl.id); end if;
    elsif ct.id is null then return jsonb_build_object('ok', false, 'client', cl.id); end if;
  end if;
  sph := case when ch = 'whatsapp' then t else ct.phone end;
  sem := case when ch = 'email' then t else ct.email end;
  -- Une seule connexion à la fois par personne : une connexion déjà ouverte est fermée.
  with d as (delete from infra_sessions where client_id is not distinct from cl.id and ((ch = 'email' and email = t) or (ch = 'whatsapp' and phone = t)) returning expires_at as e) select count(*) filter (where e > now()) into rep from d;
  raw := encode(extensions.gen_random_bytes(24), 'hex');
  insert into infra_sessions (token_hash, client_id, contact_id, name, phone, email, expires_at)
  values (encode(extensions.digest(raw, 'sha256'), 'hex'), cl.id, ct.id, ct.name, sph, sem, now() + interval '12 hours');
  delete from infra_sessions where expires_at < now();
  return jsonb_build_object('ok', true, 'session', raw, 'replaced', rep, 'client', cl.id, 'name', coalesce(ct.name, initcap(replace(split_part(t, '@', 1), '.', ' '))), 'email', sem, 'phone', sph);
end $function$;

CREATE OR REPLACE FUNCTION public.protect_admins()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare super uuid := (select id from roles where name = 'Super administrateur'); removing boolean;
begin
  if tg_op = 'UPDATE' then
    if new.user_id = auth.uid() and (new.role_id is distinct from old.role_id or new.active is distinct from old.active) then raise exception 'self_change'; end if;
    -- Un membre ne peut pas s'attribuer lui-même un poste (les postes donnent des droits) ni changer son e-mail de référence.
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
end $function$;

CREATE OR REPLACE FUNCTION public.task_transfer(p_id uuid, p_to uuid, p_note text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$;
