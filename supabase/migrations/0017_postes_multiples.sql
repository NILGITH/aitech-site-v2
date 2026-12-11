-- Plusieurs postes par personne, 4 nouveaux postes, KPI par trimestre, démarrage le 14/12/2026, assistant Claude.
do $$ declare t text; c text; begin
  foreach t in array array['roles','admins','staff_invites','task_templates','task_metrics','task_indicators','task_phase_priorities'] loop
    for c in select conname from pg_constraint where conrelid = ('public.' || t)::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%''dg''%' loop
      execute format('alter table public.%I drop constraint %I', t, c);
    end loop;
    execute format('alter table public.%I add constraint %I check (poste in (''dg'',''technicien'',''devops'',''dev_web'',''dev_mobile'',''commercial'',''resp_com'',''community'',''admin'',''cyber''))', t, t || '_poste_ck');
  end loop;
end $$;

alter table public.admins add column if not exists postes text[];
alter table public.staff_invites add column if not exists postes text[];
update public.admins set postes = array[poste] where poste is not null and postes is null;

-- Postes d'une personne : liste individuelle, sinon poste individuel, sinon poste du profil.
create or replace function public._postes(p_user uuid) returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(nullif(a.postes, '{}'), case when coalesce(a.poste, r.poste) is not null then array[coalesce(a.poste, r.poste)] else '{}'::text[] end)
  from admins a left join roles r on r.id = a.role_id where a.user_id = p_user and a.active;
$$;
create or replace function public.my_postes() returns text[] language sql stable security definer set search_path = public as $$ select coalesce(public._postes(auth.uid()), '{}'::text[]); $$;
create or replace function public.my_poste() returns text language sql stable security definer set search_path = public as $$ select (public._postes(auth.uid()))[1]; $$;
grant execute on function public.my_postes() to authenticated;
grant execute on function public.my_poste() to authenticated;

create or replace function public.my_access() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('user_id', a.user_id, 'email', coalesce(a.email, u.email), 'full_name', a.full_name, 'role', r.name, 'permissions', r.permissions, 'active', a.active,
    'poste', (public._postes(a.user_id))[1], 'postes', to_jsonb(coalesce(public._postes(a.user_id), '{}'::text[])), 'phone', a.phone)
  from admins a left join roles r on r.id = a.role_id left join auth.users u on u.id = a.user_id where a.user_id = auth.uid();
$$;
grant execute on function public.my_access() to authenticated;

-- Les tâches commencent le premier jour de la phase 1 (lundi 14/12/2026) ; une personne cumule les tâches de tous ses postes.
create or replace function public._tasks_gen(p_user uuid, p_day date) returns int language plpgsql security definer set search_path = public as $$
declare
  v_postes text[]; dow int := extract(isodow from p_day)::int; n int := 0; c int; t record;
  mstart date := date_trunc('month', p_day)::date; mend date := (date_trunc('month', p_day) + interval '1 month - 1 day')::date;
  target date; due_d date; ok boolean;
begin
  if p_day < (select min(starts) from task_phases) then return 0; end if;
  v_postes := _postes(p_user);
  if v_postes is null or cardinality(v_postes) = 0 or dow = 7 then return 0; end if;
  for t in select * from task_templates where poste = any(v_postes) and active loop
    ok := false; due_d := p_day;
    if t.freq = 'quotidien' then ok := dow <= 5;
    elsif t.freq = 'semaine' then ok := dow::text = any(string_to_array(replace(coalesce(t.days, ''), ' ', ''), ','));
    else
      if t.month_rule like 'jour:%' then target := _first_workday(mstart + (substr(t.month_rule, 6)::int - 1)); due_d := target;
      elsif t.month_rule = 'fin' then target := _first_workday(mstart + 24); due_d := _last_workday(mend);
      elsif t.month_rule = 'debut' then target := _first_workday(mstart); due_d := target + 4;
      else target := _first_workday(mstart); due_d := _last_workday(mend); end if;
      ok := (p_day = target);
    end if;
    if ok then
      insert into task_instances (user_id, day, template_id, source, freq, time_slot, title, detail, deliverable, tool, optional, due)
      values (p_user, p_day, t.id, 'modele', t.freq, t.time_slot, t.title, t.detail, t.deliverable, t.tool, t.optional, due_d)
      on conflict (user_id, day, template_id) do nothing;
      get diagnostics c = row_count; n := n + c;
    end if;
  end loop;
  return n;
end $$;

create or replace function public.task_dg_contacts() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not has_perm('taches') then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('name', a.full_name, 'email', coalesce(a.email, au.email), 'phone', a.phone))
    from admins a left join auth.users au on au.id = a.user_id where a.active and 'dg' = any(coalesce(_postes(a.user_id), '{}'::text[]))), '[]'::jsonb);
end $$;
grant execute on function public.task_dg_contacts() to authenticated;

create or replace function public.tasks_cron(p_token text, p_kind text, p_day date) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  n notification_settings%rowtype; dow int := extract(isodow from p_day)::int; prev date; out jsonb := '[]'::jsonb; dgs jsonb := '[]'::jsonb;
  u record; opens int; late int; titles jsonb; ins int;
begin
  select * into n from notification_settings where id = 1;
  if n.access_hash is null or encode(extensions.digest(p_token, 'sha256'), 'hex') <> n.access_hash then raise exception 'forbidden'; end if;
  if dow > 5 or p_day < (select min(starts) from task_phases) then return jsonb_build_object('rows', '[]'::jsonb, 'dg', '[]'::jsonb); end if;
  prev := p_day - case dow when 1 then 3 else 1 end;
  for u in select a.user_id, a.full_name, coalesce(a.email, au.email) email, a.phone, _postes(a.user_id) postes
           from admins a left join auth.users au on au.id = a.user_id
           where a.active and cardinality(coalesce(_postes(a.user_id), '{}'::text[])) > 0 loop
    perform _tasks_gen(u.user_id, p_day);
    select count(*) into opens from task_instances where user_id = u.user_id and day = p_day and status <> 'fait' and not optional;
    select count(*) into late from task_instances where user_id = u.user_id and day < p_day and day >= p_day - 14 and status <> 'fait' and freq is distinct from 'quotidien' and not optional;
    select coalesce(jsonb_agg(title order by time_slot, created_at), '[]'::jsonb) into titles from (select title, time_slot, created_at from task_instances where user_id = u.user_id and day = p_day and not optional order by time_slot, created_at limit 40) q;
    if p_kind = 'matin' then
      insert into task_relances (user_id, day, kind, detail) values (u.user_id, p_day, 'matin', opens || ' tâches') on conflict do nothing; get diagnostics ins = row_count;
      if ins > 0 then out := out || jsonb_build_array(jsonb_build_object('user_id', u.user_id, 'name', u.full_name, 'email', u.email, 'phone', u.phone, 'poste', u.postes[1], 'postes', to_jsonb(u.postes), 'open', opens, 'late', late, 'titles', titles)); end if;
    elsif p_kind = 'rapport' then
      if not exists (select 1 from task_reports where user_id = u.user_id and day = p_day) then
        insert into task_relances (user_id, day, kind, detail) values (u.user_id, p_day, 'rapport', opens || ' à finir') on conflict do nothing; get diagnostics ins = row_count;
        if ins > 0 then out := out || jsonb_build_array(jsonb_build_object('user_id', u.user_id, 'name', u.full_name, 'email', u.email, 'phone', u.phone, 'poste', u.postes[1], 'postes', to_jsonb(u.postes), 'open', opens, 'late', late)); end if;
      end if;
    elsif p_kind = 'hier' then
      if exists (select 1 from task_instances where user_id = u.user_id and day = prev) or late > 0 or not exists (select 1 from task_reports where user_id = u.user_id and day = prev) then
        insert into task_relances (user_id, day, kind, detail) values (u.user_id, p_day, 'hier', 'bilan de la veille') on conflict do nothing; get diagnostics ins = row_count;
        if ins > 0 then
          select count(*) into opens from task_instances where user_id = u.user_id and day = prev and status <> 'fait' and not optional;
          out := out || jsonb_build_array(jsonb_build_object('user_id', u.user_id, 'name', u.full_name, 'email', u.email, 'phone', u.phone, 'poste', u.postes[1], 'postes', to_jsonb(u.postes), 'late', late, 'open_prev', opens,
            'no_report', not exists (select 1 from task_reports where user_id = u.user_id and day = prev)));
        end if;
      end if;
    end if;
  end loop;
  if p_kind = 'hier' and jsonb_array_length(out) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('name', a.full_name, 'email', coalesce(a.email, au.email), 'phone', a.phone)), '[]'::jsonb) into dgs
      from admins a left join auth.users au on au.id = a.user_id where a.active and 'dg' = any(coalesce(_postes(a.user_id), '{}'::text[]));
  end if;
  return jsonb_build_object('rows', out, 'dg', dgs, 'prev', prev);
end $$;
grant execute on function public.tasks_cron(text, text, date) to anon, authenticated;

-- Invitation : plusieurs postes possibles, repris à la création du compte.
create or replace function public.invite_after_signup() returns trigger language plpgsql security definer set search_path = public as $$
declare i staff_invites%rowtype; pl text[];
begin
  select * into i from staff_invites where lower(email) = lower(new.email) and accepted_at is null and claimed_at > now() - interval '15 minutes' order by created_at desc limit 1;
  if found then
    pl := coalesce(nullif(i.postes, '{}'), case when i.poste is not null then array[i.poste] else null end);
    insert into admins (user_id, role_id, full_name, email, active, poste, postes, phone) values (new.id, i.role_id, i.full_name, new.email, true, pl[1], pl, i.phone)
    on conflict (user_id) do update set role_id = excluded.role_id, active = true, poste = coalesce(excluded.poste, admins.poste), postes = coalesce(excluded.postes, admins.postes), phone = coalesce(excluded.phone, admins.phone);
    update staff_invites set accepted_at = now() where id = i.id;
  end if;
  return new;
end $$;
create or replace function public.peek_invite(p_token text) returns jsonb language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object('email', email, 'full_name', full_name, 'role', (select name from roles where id = role_id), 'poste', coalesce(postes[1], poste))
  from staff_invites where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and accepted_at is null and expires_at > now();
$$;
grant execute on function public.peek_invite(text) to anon, authenticated;

-- Les tâches commencent lundi 14/12/2026 : rien avant.
delete from public.task_instances where day < (select min(starts) from public.task_phases);
delete from public.task_relances where day < (select min(starts) from public.task_phases);

-- KPI par trimestre : réalisé de chaque trimestre.
alter table public.task_kpis add column if not exists actuals jsonb not null default '{}'::jsonb;

-- Assistant Claude : clé API (chiffrée) et modèle ; quota quotidien par personne.
alter table public.notification_settings add column if not exists anthropic_key_enc text;
alter table public.notification_settings add column if not exists anthropic_model text;
create table if not exists public.ai_usage (user_id uuid not null references auth.users(id) on delete cascade, day date not null default current_date, n int not null default 0, primary key (user_id, day));
alter table public.ai_usage enable row level security;
drop policy if exists "ai_usage own read" on public.ai_usage;
create policy "ai_usage own read" on public.ai_usage for select using (user_id = auth.uid() or public.has_perm('taches_equipe'));
create or replace function public.ai_hit(p_limit int) returns boolean language plpgsql security definer set search_path = public as $$
declare v int;
begin
  if auth.uid() is null or not public.is_admin() then return false; end if;
  insert into ai_usage (user_id, day, n) values (auth.uid(), current_date, 1) on conflict (user_id, day) do update set n = ai_usage.n + 1 returning n into v;
  return v <= p_limit;
end $$;
grant execute on function public.ai_hit(int) to authenticated;

-- Profils des nouveaux postes.
insert into public.roles (name, description, permissions, poste) values
  ('Responsable commercial et marketing', 'Pilote la vente et le marketing : espace personnel, devis et messagerie.', array['taches','devis','messagerie'], 'resp_com'),
  ('Community manager', 'Réseaux sociaux et contenus : espace personnel et contenus du site.', array['taches','contenus'], 'community'),
  ('Administration et comptabilité', 'Facturation, encaissements, budget : espace personnel et boutique.', array['taches','boutique'], 'admin'),
  ('Consultant cybersécurité', 'Offre cybersécurité et conformité : espace personnel.', array['taches'], 'cyber')
on conflict (name) do nothing;
