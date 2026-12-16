-- 1) Tâches « n fois par semaine » : réparties sur n jours seulement ; 2) sous-tâches à cocher (proposées par l'IA).
alter table public.task_templates add column if not exists per_week integer check (per_week between 1 and 5);
alter table public.task_templates add column if not exists steps text[] not null default '{}';

-- « (2 fois par semaine) », « 3 x par semaine », « 3x/semaine » dans le titre → per_week
update public.task_templates set per_week = (substring(title from '([1-5]) ?(?:fois|x) ?(?:par|/) ?semaine'))::int
 where per_week is null and title ~* '[1-5] ?(?:fois|x) ?(?:par|/) ?semaine';

create table if not exists public.task_steps (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.task_instances(id) on delete cascade,
  position integer not null default 0,
  label text not null check (char_length(label) between 1 and 300),
  done boolean not null default false,
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists task_steps_task on public.task_steps (task_id, position);
alter table public.task_steps enable row level security;
create policy "task_steps read" on public.task_steps for select using (exists (select 1 from public.task_instances i where i.id = task_id and (i.user_id = auth.uid() or public.has_perm('taches_equipe'))));
create policy "task_steps write" on public.task_steps for all
  using (exists (select 1 from public.task_instances i where i.id = task_id and (i.user_id = auth.uid() or public.has_perm('taches_equipe'))))
  with check (exists (select 1 from public.task_instances i where i.id = task_id and (i.user_id = auth.uid() or public.has_perm('taches_equipe'))));

-- Jours de la semaine (1 = lundi) pour n occurrences
create or replace function public._spread_days(n int) returns int[] language sql immutable as $$
  select case n when 1 then array[3] when 2 then array[2,4] when 3 then array[1,3,5] when 4 then array[1,2,4,5] else array[1,2,3,4,5] end
$$;

-- Recopie les sous-tâches du modèle dans les tâches d'un jour (sans écraser ce qui existe)
create or replace function public._task_steps_fill(p_user uuid, p_day date) returns void language sql security definer set search_path = public as $$
  insert into task_steps (task_id, position, label)
  select i.id, s.ord, s.label
  from task_instances i join task_templates t on t.id = i.template_id
  cross join lateral unnest(t.steps) with ordinality as s(label, ord)
  where i.user_id = p_user and i.day = p_day and cardinality(t.steps) > 0
    and not exists (select 1 from task_steps x where x.task_id = i.id)
$$;

create or replace function public._tasks_gen(p_user uuid, p_day date) returns int language plpgsql security definer set search_path = public as $$
declare
  v_postes text[]; dow int := extract(isodow from p_day)::int; n int := 0; c int; t record;
  mstart date := date_trunc('month', p_day)::date; mend date := (date_trunc('month', p_day) + interval '1 month - 1 day')::date;
  target date; due_d date; ok boolean; f text;
begin
  if p_day < (select min(starts) from task_phases) then return 0; end if;
  v_postes := _postes(p_user);
  if v_postes is null or cardinality(v_postes) = 0 or dow = 7 then return 0; end if;
  for t in select * from task_templates where poste = any(v_postes) and active loop
    ok := false; due_d := p_day; f := t.freq;
    if t.freq = 'quotidien' then
      if t.per_week is not null then ok := dow = any(_spread_days(t.per_week)); f := 'semaine'; else ok := dow <= 5; end if;
    elsif t.freq = 'semaine' then
      if coalesce(trim(t.days), '') = '' and t.per_week is not null then ok := dow = any(_spread_days(t.per_week));
      else ok := dow::text = any(string_to_array(replace(coalesce(t.days, ''), ' ', ''), ',')); end if;
    else
      if t.month_rule like 'jour:%' then target := _first_workday(mstart + (substr(t.month_rule, 6)::int - 1)); due_d := target;
      elsif t.month_rule = 'fin' then target := _first_workday(mstart + 24); due_d := _last_workday(mend);
      elsif t.month_rule = 'debut' then target := _first_workday(mstart); due_d := target + 4;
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

-- Nettoyage : retire des jours à venir les occurrences en trop des tâches « n fois par semaine » (non commencées)
delete from public.task_instances i using public.task_templates t
 where i.template_id = t.id and t.per_week is not null and t.freq = 'quotidien' and i.day >= current_date
   and i.status = 'a_faire' and not (extract(isodow from i.day)::int = any(public._spread_days(t.per_week)));
