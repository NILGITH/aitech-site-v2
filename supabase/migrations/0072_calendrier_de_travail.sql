-- Calendrier de travail : jours et horaires de travail, jours fériés et demi-journées.
-- Toutes les dates calculées par la base (tâches du jour, échéances, rappels) s'appuient dessus.

create table if not exists public.work_week (
  dow int primary key check (dow between 1 and 7),
  works boolean not null default false,
  start_time time not null default '08:00',
  end_time time not null default '17:00',
  break_start time,
  break_end time,
  check (end_time > start_time),
  check ((break_start is null) = (break_end is null))
);
insert into public.work_week (dow, works, start_time, end_time, break_start, break_end) values
  (1, true, '08:00', '17:00', '12:00', '13:00'), (2, true, '08:00', '17:00', '12:00', '13:00'),
  (3, true, '08:00', '17:00', '12:00', '13:00'), (4, true, '08:00', '17:00', '12:00', '13:00'),
  (5, true, '08:00', '17:00', '12:00', '13:00'), (6, false, '08:00', '12:00', null, null), (7, false, '08:00', '12:00', null, null)
on conflict (dow) do nothing;

create table if not exists public.work_holidays (
  id uuid primary key default gen_random_uuid(),
  day date not null unique,
  label text not null check (char_length(label) between 1 and 80),
  kind text not null default 'ferie' check (kind in ('ferie', 'matin_off', 'apres_midi_off')),
  yearly boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.work_week enable row level security;
alter table public.work_holidays enable row level security;
drop policy if exists "work_week voir" on public.work_week;
create policy "work_week voir" on public.work_week for select to authenticated using (true);
drop policy if exists "work_week gerer" on public.work_week;
create policy "work_week gerer" on public.work_week for all to authenticated using (public.has_perm('parametres.calendrier')) with check (public.has_perm('parametres.calendrier'));
drop policy if exists "work_holidays voir" on public.work_holidays;
create policy "work_holidays voir" on public.work_holidays for select to authenticated using (true);
drop policy if exists "work_holidays gerer" on public.work_holidays;
create policy "work_holidays gerer" on public.work_holidays for all to authenticated using (public.has_perm('parametres.calendrier')) with check (public.has_perm('parametres.calendrier'));

-- Jours fériés de Côte d'Ivoire : fêtes fixes (chaque année) et fêtes chrétiennes mobiles 2026-2032.
-- Les fêtes musulmanes dépendent de l'annonce officielle de chaque année : à saisir dans les paramètres.
insert into public.work_holidays (day, label, kind, yearly) values
  ('2026-01-01', 'Jour de l’An', 'ferie', true), ('2026-05-01', 'Fête du Travail', 'ferie', true),
  ('2026-08-07', 'Fête de l’Indépendance', 'ferie', true), ('2026-08-15', 'Assomption', 'ferie', true),
  ('2026-11-01', 'Toussaint', 'ferie', true), ('2026-11-15', 'Journée nationale de la Paix', 'ferie', true),
  ('2026-12-25', 'Noël', 'ferie', true)
on conflict (day) do nothing;
do $$
declare y int; a int; b int; c int; d int; e int; f int; g int; h int; i int; k int; l int; m int; mo int; dd int; easter date;
begin
  for y in 2026..2032 loop
    a := y % 19; b := y / 100; c := y % 100; d := b / 4; e := b % 4; f := (b + 8) / 25; g := (b - f + 1) / 3;
    h := (19 * a + b - d - g + 15) % 30; i := c / 4; k := c % 4; l := (32 + 2 * e + 2 * i - h - k) % 7;
    m := (a + 11 * h + 22 * l) / 451; mo := (h + l - 7 * m + 114) / 31; dd := ((h + l - 7 * m + 114) % 31) + 1;
    easter := make_date(y, mo, dd);
    insert into public.work_holidays (day, label, kind) values
      (easter + 1, 'Lundi de Pâques', 'ferie'), (easter + 39, 'Ascension', 'ferie'), (easter + 50, 'Lundi de Pentecôte', 'ferie')
    on conflict (day) do nothing;
  end loop;
end $$;

-- Nature de la journée : null (normale), 'ferie', 'matin_off' ou 'apres_midi_off'. Une date précise l'emporte sur une fête annuelle.
create or replace function public.holiday_kind(d date) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select kind from public.work_holidays where day = d),
    (select kind from public.work_holidays where yearly and to_char(day, 'MM-DD') = to_char(d, 'MM-DD') order by day desc limit 1));
$$;
-- 0 = non travaillé, 0.5 = demi-journée, 1 = journée complète.
create or replace function public.work_fraction(d date) returns numeric
language sql stable security definer set search_path = public as $$
  select case
    when not coalesce((select works from public.work_week where dow = extract(isodow from d)::int), false) then 0
    when public.holiday_kind(d) = 'ferie' then 0
    when public.holiday_kind(d) is not null then 0.5
    else 1 end;
$$;
create or replace function public.is_workday(d date) returns boolean
language sql stable security definer set search_path = public as $$ select public.work_fraction(d) > 0 $$;
-- Premier jour travaillé à partir de d (d compris).
create or replace function public.next_workday(d date) returns date
language plpgsql stable security definer set search_path = public as $$
declare x date := d; k int := 0;
begin
  while k < 400 and not public.is_workday(x) loop x := x + 1; k := k + 1; end loop;
  return case when k >= 400 then d else x end;
end $$;
-- Dernier jour travaillé jusqu'à d (d compris).
create or replace function public.prev_workday_of(d date) returns date
language plpgsql stable security definer set search_path = public as $$
declare x date := d; k int := 0;
begin
  while k < 400 and not public.is_workday(x) loop x := x - 1; k := k + 1; end loop;
  return case when k >= 400 then d else x end;
end $$;
create or replace function public.add_workdays(d date, n int) returns date
language plpgsql stable security definer set search_path = public as $$
declare x date := d; k int := 0; g int := 0;
begin
  while k < n and g < 2000 loop x := x + 1; g := g + 1; if public.is_workday(x) then k := k + 1; end if; end loop;
  return x;
end $$;
-- Vrai si p_day est un jour travaillé tombant sur l'un des jours de semaine visés, ou le premier jour travaillé qui suit un jour visé non travaillé.
create or replace function public._dow_hit(p_day date, p_dows int[]) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare x date := p_day; k int := 0;
begin
  if not public.is_workday(p_day) then return false; end if;
  if extract(isodow from p_day)::int = any(p_dows) then return true; end if;
  x := p_day - 1;
  while k < 14 and not public.is_workday(x) loop
    if extract(isodow from x)::int = any(p_dows) then return true; end if;
    x := x - 1; k := k + 1;
  end loop;
  return false;
end $$;

revoke all on function public.holiday_kind(date), public.work_fraction(date), public.is_workday(date), public.next_workday(date),
  public.prev_workday_of(date), public.add_workdays(date, int), public._dow_hit(date, int[]) from public, anon;
grant execute on function public.holiday_kind(date), public.work_fraction(date), public.is_workday(date), public.next_workday(date),
  public.prev_workday_of(date), public.add_workdays(date, int), public._dow_hit(date, int[]) to authenticated;

-- Les anciennes fonctions de dates suivent désormais le calendrier de travail.
create or replace function public._first_workday(d date) returns date language sql stable security definer set search_path = public as $$ select public.next_workday(d) $$;
create or replace function public._last_workday(d date) returns date language sql stable security definer set search_path = public as $$ select public.prev_workday_of(d) $$;
create or replace function public._task_day(d date) returns date language sql stable security definer set search_path = public as $$
  select case when x < date '2026-12-14' then date '2026-12-14' else x end from (select public.next_workday(d) as x) s
$$;
create or replace function public._due(d date, n int) returns date language sql stable security definer set search_path = public as $$ select public.add_workdays(d, n) $$;

create or replace function public._tasks_gen(p_user uuid, p_day date) returns int language plpgsql security definer set search_path = public as $$
declare
  v_postes text[]; n int := 0; c int; t record;
  mstart date := date_trunc('month', p_day)::date; mend date := (date_trunc('month', p_day) + interval '1 month - 1 day')::date;
  target date; due_d date; ok boolean; f text;
begin
  if p_day < (select min(starts) from task_phases) then return 0; end if;
  v_postes := _postes(p_user);
  if v_postes is null or cardinality(v_postes) = 0 or not is_workday(p_day) then return 0; end if;
  for t in select * from task_templates where poste = any(v_postes) and active loop
    ok := false; due_d := p_day; f := t.freq;
    if t.freq = 'quotidien' then
      if t.per_week is not null then ok := _dow_hit(p_day, _spread_days(t.per_week)); f := 'semaine'; else ok := true; end if;
    elsif t.freq = 'semaine' then
      if coalesce(trim(t.days), '') = '' and t.per_week is not null then ok := _dow_hit(p_day, _spread_days(t.per_week));
      else ok := _dow_hit(p_day, coalesce((select array_agg(x::int) from unnest(string_to_array(replace(coalesce(t.days, ''), ' ', ''), ',')) x where x ~ '^[1-7]$'), '{}'::int[])); end if;
    else
      if t.month_rule like 'jour:%' then target := _first_workday(mstart + (substr(t.month_rule, 6)::int - 1)); due_d := target;
      elsif t.month_rule = 'fin' then target := _first_workday(mstart + 24); due_d := _last_workday(mend);
      elsif t.month_rule = 'debut' then target := _first_workday(mstart); due_d := _due(target, 4);
      else target := _first_workday(mstart); due_d := _last_workday(mend); end if;
      ok := (p_day = target);
    end if;
    if ok then
      insert into task_instances (user_id, day, template_id, source, freq, time_slot, title, detail, deliverable, tool, optional, due)
      values (p_user, p_day, t.id, 'modele', f, t.time_slot, t.title, t.detail, t.deliverable, t.tool, t.optional, due_d)
      on conflict (user_id, day, template_id) do nothing;
      get diagnostics c = row_count; n := n + c;
    end if;
  end loop;
  perform _task_steps_fill(p_user, p_day);
  return n;
end $$;

create or replace function public.tasks_cron(p_token text, p_kind text, p_day date) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  n notification_settings%rowtype; prev date; out jsonb := '[]'::jsonb; dgs jsonb := '[]'::jsonb;
  u record; opens int; late int; titles jsonb; ins int;
begin
  select * into n from notification_settings where id = 1;
  if n.access_hash is null or encode(extensions.digest(p_token, 'sha256'), 'hex') <> n.access_hash then raise exception 'forbidden'; end if;
  if not is_workday(p_day) or p_day < (select min(starts) from task_phases) then return jsonb_build_object('rows', '[]'::jsonb, 'dg', '[]'::jsonb); end if;
  prev := prev_workday_of(p_day - 1);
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
