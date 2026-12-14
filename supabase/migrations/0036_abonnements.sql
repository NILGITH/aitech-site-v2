-- Suivi des abonnements (internet, messagerie, nom de domaine, serveur, licence…) : échéances, paiements, rappels.
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  category text not null default 'autre' check (category in ('internet','messagerie','domaine','serveur','licence','telephonie','autre')),
  provider text, reference text,
  amount numeric(14,2) not null default 0 check (amount >= 0),
  currency text not null default 'FCFA' check (currency in ('FCFA','EUR','USD')),
  period text not null default 'annuel' check (period in ('mensuel','trimestriel','semestriel','annuel','biennal')),
  next_due date not null,
  auto_renew boolean not null default false,
  payment_method text,
  owner_id uuid references auth.users(id) on delete set null,
  remind_days int[] not null default '{30,15,7,3,0}',
  status text not null default 'actif' check (status in ('actif','suspendu','resilie')),
  notes text,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  due_on date not null, paid_on date not null,
  amount numeric(14,2) not null check (amount >= 0),
  method text, reference text, note text,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.subscription_reminders (
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  due_on date not null, stage int not null, sent_at timestamptz not null default now(),
  primary key (subscription_id, due_on, stage)
);
create index if not exists subscriptions_due_idx on public.subscriptions (next_due) where status = 'actif';
create index if not exists subscription_payments_sub_idx on public.subscription_payments (subscription_id, paid_on desc);
alter table public.subscriptions enable row level security;
alter table public.subscription_payments enable row level security;
alter table public.subscription_reminders enable row level security;
create policy "subscriptions compta" on public.subscriptions for all to authenticated using (public.has_perm('compta')) with check (public.has_perm('compta'));
create policy "subscription_payments compta" on public.subscription_payments for all to authenticated using (public.has_perm('compta')) with check (public.has_perm('compta'));
revoke all on public.subscriptions, public.subscription_payments, public.subscription_reminders from anon, public;
grant select, insert, update, delete on public.subscriptions, public.subscription_payments to authenticated;

create or replace function public._add_period(d date, p text) returns date language sql immutable set search_path = public as $$
  select (d + case p when 'mensuel' then interval '1 month' when 'trimestriel' then interval '3 months' when 'semestriel' then interval '6 months' when 'biennal' then interval '2 years' else interval '1 year' end)::date
$$;

-- Enregistre un paiement et avance l'échéance d'une période ; clôt la tâche de paiement.
create or replace function public.subscription_pay(p_id uuid, p_paid_on date, p_amount numeric, p_method text, p_ref text, p_note text) returns date language plpgsql security definer set search_path = public as $$
declare s subscriptions%rowtype; nd date;
begin
  if not has_perm('compta') then raise exception 'forbidden'; end if;
  select * into s from subscriptions where id = p_id for update;
  if not found then raise exception 'not_found'; end if;
  nd := _add_period(s.next_due, s.period);
  insert into subscription_payments (subscription_id, due_on, paid_on, amount, method, reference, note)
    values (p_id, s.next_due, coalesce(p_paid_on, current_date), greatest(coalesce(p_amount, s.amount), 0), nullif(p_method, ''), nullif(p_ref, ''), nullif(p_note, ''));
  update subscriptions set next_due = nd, updated_at = now() where id = p_id;
  perform _auto_close(p_id);
  return nd;
end $$;
revoke execute on function public.subscription_pay(uuid, date, numeric, text, text, text) from public, anon;
grant execute on function public.subscription_pay(uuid, date, numeric, text, text, text) to authenticated;

-- Pour le rappel quotidien (jeton serveur) : échéances à rappeler aujourd'hui, jamais deux fois la même.
create or replace function public.subscriptions_due(p_token text) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'category', x.category, 'provider', x.provider, 'reference', x.reference, 'amount', x.amount, 'currency', x.currency,
      'period', x.period, 'next_due', x.next_due, 'days_left', x.dl, 'auto_renew', x.auto_renew,
      'owner', (select jsonb_build_object('name', a.full_name, 'email', coalesce(a.email, au.email), 'phone', a.phone) from admins a left join auth.users au on au.id = a.user_id where a.user_id = x.owner_id)))
    from (select s.*, (s.next_due - current_date) as dl from subscriptions s where s.status = 'actif') x
    where (x.dl = any (x.remind_days) or (x.dl < 0 and (x.dl in (-1, -3, -7, -14, -21) or (x.dl <= -28 and x.dl % 7 = 0))))
      and not exists (select 1 from subscription_reminders r where r.subscription_id = x.id and r.due_on = x.next_due and r.stage = x.dl)
  ), '[]'::jsonb);
end $$;
create or replace function public.subscription_reminded(p_token text, p_id uuid, p_due date, p_stage int) returns void language plpgsql security definer set search_path = public as $$
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  insert into subscription_reminders (subscription_id, due_on, stage) values (p_id, p_due, p_stage) on conflict do nothing;
end $$;
revoke execute on function public.subscriptions_due(text), public.subscription_reminded(text, uuid, date, int) from public;
grant execute on function public.subscriptions_due(text), public.subscription_reminded(text, uuid, date, int) to anon, authenticated;

-- Une tâche « Payer l'abonnement » apparaît chez l'administration (ou la direction) dans les 7 jours qui précèdent l'échéance.
create or replace function public.subs_tasks_daily() returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select * from subscriptions where status = 'actif' and next_due - current_date <= 7 loop
    n := n + _auto_task(array['admin'], 'abonnement', r.id, 'sub:' || r.id || ':' || r.next_due, 'Payer l''abonnement · ' || r.name,
      coalesce(r.provider, '') || ' · ' || to_char(r.amount, 'FM999G999G999G999') || ' ' || r.currency || ' (' || r.period || ') · échéance le ' || to_char(r.next_due, 'DD/MM/YYYY') || case when r.next_due < current_date then ' · EN RETARD' else '' end,
      greatest(r.next_due, current_date), 'Paiement effectué et enregistré (Gestion › Abonnements)', case when r.next_due <= current_date + 2 then 'haute' else 'normale' end);
  end loop;
  return n;
end $$;
revoke execute on function public.subs_tasks_daily() from public, anon, authenticated;
select cron.schedule('subs-tasks-daily', '40 7 * * 1-5', 'select public.subs_tasks_daily()');
