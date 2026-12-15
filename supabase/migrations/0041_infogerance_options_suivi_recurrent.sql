-- Infogérance : options/sous-options gérées depuis le module + suivi récurrent (tickets générés automatiquement à échéance).

-- Le responsable infogérance gère les options (en plus de la gestion des contenus).
drop policy if exists "infra_options infogerance" on public.infra_options;
drop policy if exists "infra_suboptions infogerance" on public.infra_suboptions;
create policy "infra_options infogerance" on public.infra_options for all to authenticated using (public.has_perm('infogerance_admin')) with check (public.has_perm('infogerance_admin'));
create policy "infra_suboptions infogerance" on public.infra_suboptions for all to authenticated using (public.has_perm('infogerance_admin')) with check (public.has_perm('infogerance_admin'));
create policy "infra_options lecture technicien" on public.infra_options for select to authenticated using (public.has_perm('infogerance'));
create policy "infra_suboptions lecture technicien" on public.infra_suboptions for select to authenticated using (public.has_perm('infogerance'));

create table if not exists public.infra_recurrences (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.infra_clients(id) on delete cascade,
  option_id uuid references public.infra_options(id) on delete set null,
  suboption_id uuid references public.infra_suboptions(id) on delete set null,
  kind text not null default 'maintenance' check (kind in ('assistance', 'maintenance', 'incident', 'information', 'videosurveillance')),
  title text not null check (length(title) between 3 and 160),
  description text,
  priority text not null default 'normale' check (priority in ('basse', 'normale', 'haute', 'urgente')),
  frequency text not null check (frequency in ('hebdo', 'mensuel', 'trimestriel', 'semestriel', 'annuel')),
  next_due date not null,
  assigned_to uuid references public.admins(user_id) on delete set null,
  active boolean not null default true,
  last_run date,
  created_at timestamptz not null default now()
);
create index if not exists infra_recurrences_due on public.infra_recurrences (next_due) where active;
alter table public.infra_recurrences enable row level security;
create policy "infra_recurrences gestion" on public.infra_recurrences for all to authenticated using (public.has_perm('infogerance_admin')) with check (public.has_perm('infogerance_admin'));
create policy "infra_recurrences lecture" on public.infra_recurrences for select to authenticated using (public.has_perm('infogerance'));
revoke all on public.infra_recurrences from anon;

alter table public.infra_tickets add column if not exists recurrence_id uuid references public.infra_recurrences(id) on delete set null, add column if not exists period date;
create unique index if not exists infra_tickets_recurrence_period on public.infra_tickets (recurrence_id, period) where recurrence_id is not null;

create or replace function public._infra_next_date(d date, f text) returns date language sql immutable as $$
  select case f when 'hebdo' then d + 7 when 'mensuel' then (d + interval '1 month')::date when 'trimestriel' then (d + interval '3 months')::date
    when 'semestriel' then (d + interval '6 months')::date else (d + interval '1 year')::date end
$$;

-- Crée le ticket d'une échéance (une seule fois par période) et avance la prochaine date.
create or replace function public._infra_run_recurrence(p_id uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare r infra_recurrences%rowtype; c infra_clients%rowtype; o infra_options%rowtype; so infra_suboptions%rowtype; tid uuid; num text; per date; nxt date; who text;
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
end $$;

-- Quotidien : toutes les échéances arrivées.
create or replace function public.infra_recurrence_run() returns integer language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select id from infra_recurrences where active and next_due <= current_date loop
    perform _infra_run_recurrence(r.id); n := n + 1;
  end loop;
  if exists (select 1 from infra_outbox where sent_at is null) then
    begin
      perform net.http_post(url := 'https://aitech-site-v2-rho.vercel.app/api/infra/flush', headers := '{"Content-Type":"application/json"}'::jsonb, body := '{}'::jsonb);
    exception when others then null;
    end;
  end if;
  return n;
end $$;

-- « Lancer maintenant » : le responsable déclenche l'échéance de son choix.
create or replace function public.infra_recurrence_now(p_id uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  if not has_perm('infogerance_admin') then raise exception 'forbidden'; end if;
  t := _infra_run_recurrence(p_id);
  return t;
end $$;
revoke execute on function public._infra_run_recurrence(uuid), public.infra_recurrence_run() from public, anon, authenticated;
revoke execute on function public.infra_recurrence_now(uuid) from public, anon;
grant execute on function public.infra_recurrence_now(uuid) to authenticated;
select cron.schedule('infra-recurrence', '0 6 * * *', 'select public.infra_recurrence_run()');
