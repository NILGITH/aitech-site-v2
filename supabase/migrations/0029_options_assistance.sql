-- Options et sous-options d'assistance, gérées depuis le BO (Site web).
create table if not exists public.infra_options (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('assistance', 'maintenance', 'incident', 'information', 'videosurveillance')),
  label text not null check (length(label) between 2 and 120),
  description text,
  hint text,
  position int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.infra_suboptions (
  id uuid primary key default gen_random_uuid(),
  option_id uuid not null references public.infra_options(id) on delete cascade,
  label text not null check (length(label) between 2 and 120),
  description text,
  hint text,
  priority text not null default 'normale' check (priority in ('basse', 'normale', 'haute', 'urgente')),
  position int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.infra_options enable row level security;
alter table public.infra_suboptions enable row level security;
create policy "infra_options gestion" on public.infra_options for all to authenticated using (public.has_perm('contenus')) with check (public.has_perm('contenus'));
create policy "infra_suboptions gestion" on public.infra_suboptions for all to authenticated using (public.has_perm('contenus')) with check (public.has_perm('contenus'));
revoke all on public.infra_options, public.infra_suboptions from anon;

alter table public.infra_tickets add column if not exists option_label text, add column if not exists suboption_label text;

-- Liste publique (protégée par la clé du serveur) des options actives.
create or replace function public.infra_options_list(p_token text) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'kind', o.kind, 'label', o.label, 'description', o.description, 'hint', o.hint,
    'subs', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'label', s.label, 'description', s.description, 'hint', s.hint, 'priority', s.priority) order by s.position, s.label) from infra_suboptions s where s.option_id = o.id and s.active), '[]'::jsonb)) order by o.position, o.label)
    from infra_options o where o.active), '[]'::jsonb);
end $$;

create or replace function public.infra_ticket_create_v2(p_token text, p_session text, p_kind text, p_option uuid, p_suboption uuid, p_priority text, p_subject text, p_description text, p_name text) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare s infra_sessions; c infra_clients; nm text; num text; tid uuid; o infra_options; so infra_suboptions; ol text; sl text;
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  s := _infra_sess(p_session);
  if s.token_hash is null then return jsonb_build_object('ok', false, 'error', 'session'); end if;
  if p_kind not in ('assistance', 'maintenance', 'incident', 'information', 'videosurveillance') or p_priority not in ('basse', 'normale', 'haute', 'urgente') then return jsonb_build_object('ok', false, 'error', 'invalide'); end if;
  if p_option is not null then
    select * into o from infra_options where id = p_option and active and kind = p_kind;
    if o.id is null then return jsonb_build_object('ok', false, 'error', 'option'); end if;
    ol := o.label;
  elsif exists (select 1 from infra_options where kind = p_kind and active) then return jsonb_build_object('ok', false, 'error', 'option'); end if;
  if p_suboption is not null then
    select * into so from infra_suboptions where id = p_suboption and active and option_id = p_option;
    if so.id is null then return jsonb_build_object('ok', false, 'error', 'option'); end if;
    sl := so.label;
  elsif p_option is not null and exists (select 1 from infra_suboptions where option_id = p_option and active) then return jsonb_build_object('ok', false, 'error', 'option'); end if;
  if length(trim(coalesce(p_subject, ''))) < 3 or length(trim(coalesce(p_description, ''))) < 5 or length(p_subject) > 200 or length(p_description) > 5000 then return jsonb_build_object('ok', false, 'error', 'invalide'); end if;
  if (select count(*) from infra_tickets where created_at > now() - interval '1 hour' and coalesce(requester_phone, requester_email) = coalesce(s.phone, s.email)) >= 15 then return jsonb_build_object('ok', false, 'error', 'trop'); end if;
  nm := coalesce(nullif(trim(s.name), ''), nullif(trim(p_name), ''));
  if nm is null then return jsonb_build_object('ok', false, 'error', 'nom'); end if;
  if s.client_id is not null then select * into c from infra_clients where id = s.client_id; end if;
  num := infra_next_number();
  insert into infra_tickets (number, client_id, requester_name, requester_phone, requester_email, kind, priority, subject, description, source, option_label, suboption_label)
  values (num, s.client_id, left(nm, 120), s.phone, s.email, p_kind, p_priority, trim(p_subject), trim(p_description), 'client', ol, sl) returning id into tid;
  insert into infra_events (ticket_id, kind, side, author, body) values (tid, 'creation', 'client', nm, 'Demande créée');
  return jsonb_build_object('ok', true, 'id', tid, 'number', num, 'client', c.name, 'name', nm, 'option', ol, 'suboption', sl);
end $$;

revoke execute on function public.infra_options_list(text), public.infra_ticket_create_v2(text, text, text, uuid, uuid, text, text, text, text) from public;
grant execute on function public.infra_options_list(text), public.infra_ticket_create_v2(text, text, text, uuid, uuid, text, text, text, text) to anon, authenticated;
revoke execute on function public.infra_ticket_create(text, text, text, text, text, text, text) from anon, authenticated;

create or replace function public.infra_ticket_get(p_token text, p_session text, p_id uuid) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare s infra_sessions; t infra_tickets; tech text;
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  s := _infra_sess(p_session);
  if s.token_hash is null then return null; end if;
  select * into t from infra_tickets where id = p_id and ((s.client_id is not null and client_id = s.client_id) or (s.client_id is null and client_id is null and requester_phone = s.phone));
  if t.id is null then return null; end if;
  select full_name into tech from admins where user_id = t.assigned_to;
  return jsonb_build_object('ticket', jsonb_build_object('id', t.id, 'number', t.number, 'kind', t.kind, 'option_label', t.option_label, 'suboption_label', t.suboption_label, 'priority', t.priority, 'subject', t.subject, 'description', t.description, 'status', t.status,
    'created_at', t.created_at, 'resolution', t.resolution, 'requester_name', t.requester_name, 'technician', tech),
    'events', coalesce((select jsonb_agg(jsonb_build_object('kind', e.kind, 'side', e.side, 'author', case when e.side = 'equipe' then 'AITECH' else e.author end, 'body', e.body, 'created_at', e.created_at) order by e.created_at)
      from infra_events e where e.ticket_id = t.id and not e.internal and e.kind in ('message', 'statut')), '[]'::jsonb));
end $$;

create or replace function public.infra_ticket_list(p_token text, p_session text) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare s infra_sessions;
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  s := _infra_sess(p_session);
  if s.token_hash is null then return null; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
    select t.id, t.number, t.kind, t.option_label, t.suboption_label, t.priority, t.subject, t.status, t.created_at, t.updated_at, t.requester_name
    from infra_tickets t
    where (s.client_id is not null and t.client_id = s.client_id) or (s.client_id is null and t.client_id is null and t.requester_phone = s.phone)
    order by t.created_at desc limit 200) x), '[]'::jsonb);
end $$;

-- Options de départ (modifiables ensuite dans le BO).
do $$
declare o uuid;
begin
  if exists (select 1 from infra_options) then return; end if;
  insert into infra_options (kind, label, description, position) values ('assistance', 'Poste de travail', 'Ordinateur, imprimante, périphériques', 1) returning id into o;
  insert into infra_suboptions (option_id, label, priority, position) values (o, 'Ordinateur lent ou qui bloque', 'normale', 1), (o, 'Installation ou configuration d’un logiciel', 'normale', 2), (o, 'Imprimante ou scanner', 'normale', 3), (o, 'Nouvel employé à équiper', 'basse', 4);
  insert into infra_options (kind, label, description, position) values ('assistance', 'Messagerie et comptes', 'E-mail, mots de passe, accès', 2) returning id into o;
  insert into infra_suboptions (option_id, label, priority, position) values (o, 'Mot de passe oublié ou compte bloqué', 'haute', 1), (o, 'Création ou suppression d’une boîte e-mail', 'normale', 2), (o, 'Problème d’envoi ou de réception', 'haute', 3);
  insert into infra_options (kind, label, description, position) values ('assistance', 'Réseau et Internet', 'Wi-Fi, connexion, partage', 3) returning id into o;
  insert into infra_suboptions (option_id, label, priority, position) values (o, 'Pas de connexion Internet', 'urgente', 1), (o, 'Wi-Fi faible ou instable', 'normale', 2), (o, 'Accès à un dossier ou serveur partagé', 'normale', 3);
  insert into infra_options (kind, label, description, position) values ('maintenance', 'Maintenance préventive', 'Contrôle régulier du parc', 1) returning id into o;
  insert into infra_suboptions (option_id, label, priority, position) values (o, 'Contrôle des ordinateurs', 'basse', 1), (o, 'Contrôle du réseau et du Wi-Fi', 'basse', 2), (o, 'Contrôle des sauvegardes', 'normale', 3);
  insert into infra_options (kind, label, description, position) values ('maintenance', 'Mises à jour', 'Systèmes et logiciels', 2) returning id into o;
  insert into infra_suboptions (option_id, label, priority, position) values (o, 'Mises à jour Windows ou macOS', 'basse', 1), (o, 'Antivirus et sécurité', 'normale', 2), (o, 'Mise à jour d’un logiciel métier', 'normale', 3);
  insert into infra_options (kind, label, description, position) values ('incident', 'Panne d’équipement', 'Un matériel ne fonctionne plus', 1) returning id into o;
  insert into infra_suboptions (option_id, label, priority, position) values (o, 'Ordinateur qui ne démarre plus', 'haute', 1), (o, 'Serveur ou NAS en panne', 'urgente', 2), (o, 'Routeur, switch ou borne Wi-Fi en panne', 'urgente', 3), (o, 'Onduleur ou alimentation', 'haute', 4);
  insert into infra_options (kind, label, description, position) values ('incident', 'Problème logiciel ou de données', 'Application, fichiers, virus', 2) returning id into o;
  insert into infra_suboptions (option_id, label, priority, position) values (o, 'Application qui ne s’ouvre plus', 'haute', 1), (o, 'Fichiers perdus ou à restaurer', 'haute', 2), (o, 'Virus ou comportement suspect', 'urgente', 3);
  insert into infra_options (kind, label, description, position) values ('information', 'Renseignement', 'Une question ou un conseil', 1) returning id into o;
  insert into infra_suboptions (option_id, label, priority, position) values (o, 'Conseil sur un achat de matériel', 'basse', 1), (o, 'Question sur ma prestation en cours', 'basse', 2), (o, 'Demande de devis ou d’évolution', 'normale', 3);
  insert into infra_options (kind, label, description, position) values ('videosurveillance', 'Caméras et enregistreur', 'Matériel de surveillance', 1) returning id into o;
  insert into infra_suboptions (option_id, label, priority, position) values (o, 'Une caméra n’affiche plus d’image', 'haute', 1), (o, 'L’enregistreur n’enregistre plus', 'urgente', 2), (o, 'Image floue, sombre ou mal orientée', 'normale', 3), (o, 'Ajout ou déplacement d’une caméra', 'basse', 4);
  insert into infra_options (kind, label, description, position) values ('videosurveillance', 'Accès aux images', 'Consultation à distance, relecture', 2) returning id into o;
  insert into infra_suboptions (option_id, label, priority, position) values (o, 'Accès à distance (application) impossible', 'haute', 1), (o, 'Extraire une séquence enregistrée', 'normale', 2), (o, 'Changer un mot de passe ou un accès', 'normale', 3);
end $$;
