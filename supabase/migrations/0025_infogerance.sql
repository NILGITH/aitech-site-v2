-- Module Infogérance : espaces clients (entreprises et particuliers), tickets, assignation, rapports
create table if not exists public.infra_clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,60}$'),
  domain text,
  logo_url text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.infra_contacts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.infra_clients(id) on delete cascade,
  name text not null,
  phone text,
  email text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists infra_contacts_client_idx on public.infra_contacts (client_id);
create table if not exists public.infra_tickets (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  client_id uuid references public.infra_clients(id) on delete set null,
  requester_name text not null,
  requester_phone text,
  requester_email text,
  kind text not null check (kind in ('assistance', 'maintenance', 'incident', 'information', 'videosurveillance')),
  priority text not null default 'normale' check (priority in ('basse', 'normale', 'haute', 'urgente')),
  subject text not null,
  description text not null,
  status text not null default 'ouvert' check (status in ('ouvert', 'assigne', 'en_cours', 'en_attente', 'resolu', 'cloture')),
  assigned_to uuid references public.admins(user_id) on delete set null,
  assigned_at timestamptz,
  first_response_at timestamptz,
  resolution text,
  resolved_at timestamptz,
  closed_at timestamptz,
  source text not null default 'client' check (source in ('client', 'equipe')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists infra_tickets_client_idx on public.infra_tickets (client_id);
create index if not exists infra_tickets_assignee_idx on public.infra_tickets (assigned_to);
create index if not exists infra_tickets_created_idx on public.infra_tickets (created_at);
create index if not exists infra_tickets_phone_idx on public.infra_tickets (requester_phone);
create table if not exists public.infra_events (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.infra_tickets(id) on delete cascade,
  kind text not null check (kind in ('creation', 'message', 'statut', 'assignation', 'note')),
  side text not null check (side in ('client', 'equipe')),
  author text,
  body text,
  internal boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists infra_events_ticket_idx on public.infra_events (ticket_id, created_at);
create table if not exists public.infra_otp (
  id uuid primary key default gen_random_uuid(),
  target text not null,
  client_id uuid,
  code_hash text not null,
  attempts int not null default 0,
  used boolean not null default false,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists infra_otp_target_idx on public.infra_otp (target, created_at);
create table if not exists public.infra_sessions (
  token_hash text primary key,
  client_id uuid references public.infra_clients(id) on delete cascade,
  contact_id uuid references public.infra_contacts(id) on delete set null,
  name text,
  phone text,
  email text,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table public.infra_clients enable row level security;
alter table public.infra_contacts enable row level security;
alter table public.infra_tickets enable row level security;
alter table public.infra_events enable row level security;
alter table public.infra_otp enable row level security;
alter table public.infra_sessions enable row level security;

-- Personnel : le responsable voit tout, un technicien ne voit que ses tickets
create policy "infra_clients lecture" on public.infra_clients for select to authenticated using (has_perm('infogerance') or has_perm('infogerance_admin'));
create policy "infra_clients gestion" on public.infra_clients for all to authenticated using (has_perm('infogerance_admin')) with check (has_perm('infogerance_admin'));
create policy "infra_contacts lecture" on public.infra_contacts for select to authenticated using (has_perm('infogerance_admin'));
create policy "infra_contacts gestion" on public.infra_contacts for all to authenticated using (has_perm('infogerance_admin')) with check (has_perm('infogerance_admin'));
create policy "infra_tickets lecture" on public.infra_tickets for select to authenticated using (has_perm('infogerance_admin') or (has_perm('infogerance') and assigned_to = auth.uid()));
create policy "infra_tickets creation" on public.infra_tickets for insert to authenticated with check (has_perm('infogerance_admin'));
create policy "infra_tickets modification" on public.infra_tickets for update to authenticated using (has_perm('infogerance_admin') or (has_perm('infogerance') and assigned_to = auth.uid())) with check (has_perm('infogerance_admin') or (has_perm('infogerance') and assigned_to = auth.uid()));
create policy "infra_events lecture" on public.infra_events for select to authenticated using (exists (select 1 from public.infra_tickets t where t.id = ticket_id and (has_perm('infogerance_admin') or (has_perm('infogerance') and t.assigned_to = auth.uid()))));
create policy "infra_events ajout" on public.infra_events for insert to authenticated with check (side = 'equipe' and exists (select 1 from public.infra_tickets t where t.id = ticket_id and (has_perm('infogerance_admin') or (has_perm('infogerance') and t.assigned_to = auth.uid()))));

create or replace function public._srv_ok(p_token text) returns boolean language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from notification_settings n where n.id = 1 and n.access_hash is not null and p_token is not null and encode(extensions.digest(p_token, 'sha256'), 'hex') = n.access_hash);
$$;
create or replace function public._norm_phone(p text) returns text language sql immutable set search_path = public as $$
  select case when length(d) = 10 then '225' || d else regexp_replace(d, '^00', '') end from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') d) s;
$$;
create or replace function public._infra_sess(p_session text) returns public.infra_sessions language sql stable security definer set search_path = public, extensions as $$
  select s from infra_sessions s where s.token_hash = encode(extensions.digest(coalesce(p_session, ''), 'sha256'), 'hex') and s.expires_at > now();
$$;
create or replace function public.infra_next_number() returns text language plpgsql security definer set search_path = public as $$
declare y text := to_char(now(), 'YYYY'); n int;
begin
  perform pg_advisory_xact_lock(7340);
  select coalesce(max(substring(number from '(\d+)$')::int), 0) + 1 into n from infra_tickets where number like 'INF-' || y || '-%';
  return 'INF-' || y || '-' || lpad(n::text, 4, '0');
end $$;

-- Demande de code : renvoie le code au serveur du site (qui l'envoie par WhatsApp ou e-mail), jamais au navigateur
create or replace function public.infra_otp_request(p_token text, p_slug text, p_target text) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare t text := lower(trim(coalesce(p_target, ''))); ch text; cl infra_clients%rowtype; ct infra_contacts%rowtype; code text; b bytea;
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
  else
    if ch <> 'whatsapp' then return jsonb_build_object('ok', false, 'error', 'telephone'); end if;
  end if;
  b := extensions.gen_random_bytes(4);
  code := lpad((((get_byte(b, 0)::bigint << 24) + (get_byte(b, 1) << 16) + (get_byte(b, 2) << 8) + get_byte(b, 3)) % 1000000)::text, 6, '0');
  insert into infra_otp (target, client_id, code_hash, expires_at) values (t, cl.id, encode(extensions.digest(code || ':' || t, 'sha256'), 'hex'), now() + interval '10 minutes');
  delete from infra_otp where created_at < now() - interval '2 days';
  return jsonb_build_object('ok', true, 'sent', true, 'code', code, 'channel', ch, 'target', t, 'name', ct.name);
end $$;

create or replace function public.infra_otp_verify(p_token text, p_slug text, p_target text, p_code text) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare t text := lower(trim(coalesce(p_target, ''))); ch text; cl infra_clients%rowtype; o infra_otp%rowtype; ct infra_contacts%rowtype; raw text;
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  ch := case when t like '%@%' then 'email' else 'whatsapp' end;
  if ch = 'whatsapp' then t := _norm_phone(t); end if;
  if coalesce(p_slug, '') <> '' then
    select * into cl from infra_clients where slug = p_slug and active;
    if cl.id is null then return jsonb_build_object('ok', false); end if;
  end if;
  select * into o from infra_otp where target = t and client_id is not distinct from cl.id and not used and expires_at > now() order by created_at desc limit 1;
  if o.id is null or o.attempts >= 5 then return jsonb_build_object('ok', false); end if;
  update infra_otp set attempts = attempts + 1 where id = o.id;
  if o.code_hash <> encode(extensions.digest(trim(coalesce(p_code, '')) || ':' || t, 'sha256'), 'hex') then return jsonb_build_object('ok', false); end if;
  update infra_otp set used = true where id = o.id;
  if cl.id is not null then
    select * into ct from infra_contacts c where c.client_id = cl.id and c.active and ((ch = 'email' and lower(c.email) = t) or (ch = 'whatsapp' and _norm_phone(c.phone) = t)) limit 1;
    if ct.id is null then return jsonb_build_object('ok', false); end if;
  end if;
  raw := encode(extensions.gen_random_bytes(24), 'hex');
  insert into infra_sessions (token_hash, client_id, contact_id, name, phone, email, expires_at)
  values (encode(extensions.digest(raw, 'sha256'), 'hex'), cl.id, ct.id, ct.name, case when ch = 'whatsapp' then t else ct.phone end, case when ch = 'email' then t else ct.email end, now() + interval '12 hours');
  delete from infra_sessions where expires_at < now();
  return jsonb_build_object('ok', true, 'session', raw);
end $$;

create or replace function public.infra_session_get(p_token text, p_session text) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare s infra_sessions; c infra_clients;
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  s := _infra_sess(p_session);
  if s.token_hash is null then return null; end if;
  if s.client_id is not null then select * into c from infra_clients where id = s.client_id; end if;
  return jsonb_build_object('name', s.name, 'phone', s.phone, 'email', s.email, 'client', case when c.id is null then null else jsonb_build_object('id', c.id, 'name', c.name, 'slug', c.slug, 'logo_url', c.logo_url) end);
end $$;

create or replace function public.infra_session_end(p_token text, p_session text) returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  delete from infra_sessions where token_hash = encode(extensions.digest(coalesce(p_session, ''), 'sha256'), 'hex');
end $$;

create or replace function public.infra_ticket_create(p_token text, p_session text, p_kind text, p_priority text, p_subject text, p_description text, p_name text) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare s infra_sessions; c infra_clients; nm text; num text; tid uuid;
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  s := _infra_sess(p_session);
  if s.token_hash is null then return jsonb_build_object('ok', false, 'error', 'session'); end if;
  if p_kind not in ('assistance', 'maintenance', 'incident', 'information', 'videosurveillance') or p_priority not in ('basse', 'normale', 'haute', 'urgente') then return jsonb_build_object('ok', false, 'error', 'invalide'); end if;
  if length(trim(coalesce(p_subject, ''))) < 3 or length(trim(coalesce(p_description, ''))) < 5 or length(p_subject) > 200 or length(p_description) > 5000 then return jsonb_build_object('ok', false, 'error', 'invalide'); end if;
  if (select count(*) from infra_tickets where created_at > now() - interval '1 hour' and coalesce(requester_phone, requester_email) = coalesce(s.phone, s.email)) >= 15 then return jsonb_build_object('ok', false, 'error', 'trop'); end if;
  nm := coalesce(nullif(trim(s.name), ''), nullif(trim(p_name), ''));
  if nm is null then return jsonb_build_object('ok', false, 'error', 'nom'); end if;
  if s.client_id is not null then select * into c from infra_clients where id = s.client_id; end if;
  num := infra_next_number();
  insert into infra_tickets (number, client_id, requester_name, requester_phone, requester_email, kind, priority, subject, description, source)
  values (num, s.client_id, left(nm, 120), s.phone, s.email, p_kind, p_priority, trim(p_subject), trim(p_description), 'client') returning id into tid;
  insert into infra_events (ticket_id, kind, side, author, body) values (tid, 'creation', 'client', nm, 'Demande créée');
  return jsonb_build_object('ok', true, 'id', tid, 'number', num, 'client', c.name, 'name', nm);
end $$;

create or replace function public.infra_ticket_list(p_token text, p_session text) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare s infra_sessions;
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  s := _infra_sess(p_session);
  if s.token_hash is null then return null; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
    select t.id, t.number, t.kind, t.priority, t.subject, t.status, t.created_at, t.updated_at, t.requester_name
    from infra_tickets t
    where (s.client_id is not null and t.client_id = s.client_id) or (s.client_id is null and t.client_id is null and t.requester_phone = s.phone)
    order by t.created_at desc limit 200) x), '[]'::jsonb);
end $$;

create or replace function public.infra_ticket_get(p_token text, p_session text, p_id uuid) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare s infra_sessions; t infra_tickets; tech text;
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  s := _infra_sess(p_session);
  if s.token_hash is null then return null; end if;
  select * into t from infra_tickets where id = p_id and ((s.client_id is not null and client_id = s.client_id) or (s.client_id is null and client_id is null and requester_phone = s.phone));
  if t.id is null then return null; end if;
  select full_name into tech from admins where user_id = t.assigned_to;
  return jsonb_build_object('ticket', jsonb_build_object('id', t.id, 'number', t.number, 'kind', t.kind, 'priority', t.priority, 'subject', t.subject, 'description', t.description, 'status', t.status,
    'created_at', t.created_at, 'resolution', t.resolution, 'requester_name', t.requester_name, 'technician', tech),
    'events', coalesce((select jsonb_agg(jsonb_build_object('kind', e.kind, 'side', e.side, 'author', case when e.side = 'equipe' then 'AITECH' else e.author end, 'body', e.body, 'created_at', e.created_at) order by e.created_at)
      from infra_events e where e.ticket_id = t.id and not e.internal and e.kind in ('message', 'statut')), '[]'::jsonb));
end $$;

create or replace function public.infra_comment_add(p_token text, p_session text, p_id uuid, p_body text) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare s infra_sessions; t infra_tickets;
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  s := _infra_sess(p_session);
  if s.token_hash is null then return jsonb_build_object('ok', false, 'error', 'session'); end if;
  if length(trim(coalesce(p_body, ''))) < 2 or length(p_body) > 3000 then return jsonb_build_object('ok', false, 'error', 'invalide'); end if;
  select * into t from infra_tickets where id = p_id and ((s.client_id is not null and client_id = s.client_id) or (s.client_id is null and client_id is null and requester_phone = s.phone));
  if t.id is null then return jsonb_build_object('ok', false, 'error', 'introuvable'); end if;
  if t.status = 'cloture' then return jsonb_build_object('ok', false, 'error', 'cloture'); end if;
  insert into infra_events (ticket_id, kind, side, author, body) values (t.id, 'message', 'client', coalesce(s.name, t.requester_name), trim(p_body));
  update infra_tickets set updated_at = now(), status = case when status = 'resolu' then 'en_cours' else status end, resolved_at = case when status = 'resolu' then null else resolved_at end where id = t.id;
  return jsonb_build_object('ok', true, 'number', t.number, 'subject', t.subject, 'assigned_to', t.assigned_to);
end $$;

-- Techniciens assignables (personnel disposant du module)
create or replace function public.infra_techs() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not (has_perm('infogerance') or has_perm('infogerance_admin')) then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('user_id', a.user_id, 'full_name', coalesce(a.full_name, a.email), 'email', a.email, 'phone', a.phone) order by coalesce(a.full_name, a.email))
    from admins a where a.active and ('*' = any(_eff_perms(a.user_id)) or 'infogerance' = any(_eff_perms(a.user_id)))), '[]'::jsonb);
end $$;

revoke execute on function public._srv_ok(text), public._norm_phone(text), public._infra_sess(text) from public, anon, authenticated;
revoke execute on function public.infra_next_number(), public.infra_techs() from public, anon;
grant execute on function public.infra_next_number(), public.infra_techs() to authenticated;
revoke execute on function public.infra_otp_request(text, text, text), public.infra_otp_verify(text, text, text, text), public.infra_session_get(text, text), public.infra_session_end(text, text),
  public.infra_ticket_create(text, text, text, text, text, text, text), public.infra_ticket_list(text, text), public.infra_ticket_get(text, text, uuid), public.infra_comment_add(text, text, uuid, text) from public;
grant execute on function public.infra_otp_request(text, text, text), public.infra_otp_verify(text, text, text, text), public.infra_session_get(text, text), public.infra_session_end(text, text),
  public.infra_ticket_create(text, text, text, text, text, text, text), public.infra_ticket_list(text, text), public.infra_ticket_get(text, text, uuid), public.infra_comment_add(text, text, uuid, text) to anon, authenticated;

-- Droits : le responsable (Admin) voit tout et assigne ; le technicien traite ses tickets
update public.roles set permissions = (select array(select distinct unnest(permissions || array['infogerance', 'infogerance_admin']))) where poste = 'admin';
update public.roles set permissions = (select array(select distinct unnest(permissions || array['infogerance']))) where poste = 'technicien';

create or replace function public.infra_staff_contact(p_token text, p_user uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  return (select jsonb_build_object('name', coalesce(a.full_name, a.email), 'email', a.email, 'phone', a.phone) from admins a where a.user_id = p_user and a.active);
end $$;
revoke execute on function public.infra_staff_contact(text, uuid) from public;
grant execute on function public.infra_staff_contact(text, uuid) to anon, authenticated;
