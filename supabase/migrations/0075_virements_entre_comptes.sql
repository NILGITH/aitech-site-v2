-- Virements entre comptes de trésorerie (caisse, banque, mobile money)
create table if not exists public.acc_transfers (
  id uuid primary key default gen_random_uuid(),
  from_account_id uuid not null references public.acc_accounts(id) on delete restrict,
  to_account_id uuid not null references public.acc_accounts(id) on delete restrict,
  amount numeric not null check (amount > 0),
  fee numeric not null default 0 check (fee >= 0),
  moved_on date not null default current_date,
  reference text,
  notes text,
  files jsonb not null default '[]'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint acc_transfers_distinct check (from_account_id <> to_account_id)
);
create index if not exists acc_transfers_from_idx on public.acc_transfers (from_account_id);
create index if not exists acc_transfers_to_idx on public.acc_transfers (to_account_id);
alter table public.acc_transfers enable row level security;
drop policy if exists "acc_transfers compta" on public.acc_transfers;
create policy "acc_transfers compta" on public.acc_transfers for all using (public.has_perm('compta')) with check (public.has_perm('compta'));

create or replace view public.acc_account_balances with (security_invoker = true) as
select a.*, a.opening
  + coalesce((select sum(amount) from public.acc_payments p where p.account_id = a.id), 0)
  - coalesce((select sum(amount) from public.acc_expenses e where e.account_id = a.id and e.status = 'paye'), 0)
  + coalesce((select sum(amount) from public.acc_transfers t where t.to_account_id = a.id), 0)
  - coalesce((select sum(amount + fee) from public.acc_transfers t where t.from_account_id = a.id), 0) as balance
from public.acc_accounts a;
