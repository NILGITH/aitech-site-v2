-- Types de demande gérables depuis l'infogérance (ajout, modification, masquage, suppression des types personnalisés).
create table if not exists public.infra_kinds (
  slug text primary key check (slug ~ '^[a-z0-9_]{2,30}$'),
  label text not null check (length(label) between 2 and 80),
  hint text,
  icon text not null default 'assistance' check (icon in ('assistance', 'maintenance', 'incident', 'information', 'videosurveillance')),
  position int not null default 0,
  active boolean not null default true,
  builtin boolean not null default false,
  created_at timestamptz not null default now()
);
insert into public.infra_kinds (slug, label, hint, icon, position, builtin) values
  ('assistance', 'Assistance', 'Un besoin d’aide ou d’accompagnement', 'assistance', 1, true),
  ('maintenance', 'Maintenance', 'Entretien, mise à jour, contrôle', 'maintenance', 2, true),
  ('incident', 'Résolution de problème', 'Quelque chose ne fonctionne plus', 'incident', 3, true),
  ('information', 'Demande d’information', 'Une question, un conseil, un renseignement', 'information', 4, true),
  ('videosurveillance', 'Vidéosurveillance', 'Caméras, enregistreur, accès aux images', 'videosurveillance', 5, true)
on conflict do nothing;
alter table public.infra_kinds enable row level security;
create policy "infra_kinds gestion" on public.infra_kinds for all to authenticated using (public.has_perm('infogerance_admin')) with check (public.has_perm('infogerance_admin'));
create policy "infra_kinds lecture" on public.infra_kinds for select to authenticated using (public.has_perm('infogerance'));
revoke all on public.infra_kinds from anon;

alter table public.infra_tickets drop constraint if exists infra_tickets_kind_check;
alter table public.infra_options drop constraint if exists infra_options_kind_check;
alter table public.infra_recurrences drop constraint if exists infra_recurrences_kind_check;

create or replace function public.infra_kinds_list(p_token text) returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('slug', k.slug, 'label', k.label, 'hint', k.hint, 'icon', k.icon, 'active', k.active, 'builtin', k.builtin) order by k.position, k.label) from infra_kinds k), '[]'::jsonb);
end $$;
revoke execute on function public.infra_kinds_list(text) from public;
grant execute on function public.infra_kinds_list(text) to anon, authenticated;

-- Création d'un ticket par le client : le type doit exister et être actif.
create or replace function public.infra_ticket_create_v2(p_token text, p_session text, p_kind text, p_option uuid, p_suboption uuid, p_priority text, p_subject text, p_description text, p_name text)
 returns jsonb language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare s infra_sessions; c infra_clients; nm text; num text; tid uuid; o infra_options; so infra_suboptions; ol text; sl text;
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  s := _infra_sess(p_session);
  if s.token_hash is null then return jsonb_build_object('ok', false, 'error', 'session'); end if;
  if not exists (select 1 from infra_kinds where slug = p_kind and active) or p_priority not in ('basse', 'normale', 'haute', 'urgente') then return jsonb_build_object('ok', false, 'error', 'invalide'); end if;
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
end $function$;
