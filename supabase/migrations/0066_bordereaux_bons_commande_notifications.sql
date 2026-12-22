-- Bordereaux de livraison (vente et livraison de matériel), bons de commande (acquisition de matériel)
-- et contacts à prévenir (comptabilité + DG) pour les notifications WhatsApp sur factures et dépenses.

create table if not exists public.acc_delivery_notes (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  invoice_id uuid references public.acc_invoices(id) on delete set null,
  quote_id uuid references public.quotes(id) on delete set null,
  client_name text not null,
  client_phone text,
  delivery_address text,
  delivered_on date not null default current_date,
  items jsonb not null default '[]'::jsonb,           -- [{designation, qty, serial}]
  status text not null default 'brouillon' check (status in ('brouillon', 'livre')),
  receiver_name text,                                   -- personne qui a réceptionné
  notes text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create table if not exists public.acc_purchase_orders (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  expense_id uuid references public.acc_expenses(id) on delete set null,
  supplier_name text not null,
  supplier_contact text,
  ordered_on date not null default current_date,
  expected_on date,
  delivery_place text,
  items jsonb not null default '[]'::jsonb,           -- [{designation, qty, unit_price}]
  status text not null default 'brouillon' check (status in ('brouillon', 'commande', 'recu', 'annule')),
  notes text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists idx_acc_delivery_notes_invoice_id on public.acc_delivery_notes (invoice_id);
create index if not exists idx_acc_delivery_notes_quote_id on public.acc_delivery_notes (quote_id);
create index if not exists idx_acc_purchase_orders_expense_id on public.acc_purchase_orders (expense_id);

alter table public.acc_delivery_notes enable row level security;
alter table public.acc_purchase_orders enable row level security;
drop policy if exists "acc_delivery_notes compta" on public.acc_delivery_notes;
drop policy if exists "acc_purchase_orders compta" on public.acc_purchase_orders;
create policy "acc_delivery_notes compta" on public.acc_delivery_notes for all
  using ((select public.has_perm('compta'))) with check ((select public.has_perm('compta')));
create policy "acc_purchase_orders compta" on public.acc_purchase_orders for all
  using ((select public.has_perm('compta'))) with check ((select public.has_perm('compta')));

-- Numérotation BL-AAAA-NNN et BC-AAAA-NNN
create or replace function public.acc_next_doc_number(p_kind text) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare n integer; pre text; yr text := to_char(current_date, 'YYYY');
begin
  if not public.has_perm('compta') then raise exception 'forbidden'; end if;
  if p_kind = 'bl' then
    pre := 'BL';
    select coalesce(max((regexp_replace(number, '^.*-', ''))::integer), 0) + 1 into n from public.acc_delivery_notes where number like 'BL-' || yr || '-%';
  elsif p_kind = 'bc' then
    pre := 'BC';
    select coalesce(max((regexp_replace(number, '^.*-', ''))::integer), 0) + 1 into n from public.acc_purchase_orders where number like 'BC-' || yr || '-%';
  else raise exception 'type inconnu'; end if;
  return pre || '-' || yr || '-' || lpad(n::text, 3, '0');
end $$;
revoke execute on function public.acc_next_doc_number(text) from public, anon;
grant execute on function public.acc_next_doc_number(text) to authenticated;

-- Personnes à prévenir sur WhatsApp : DG + toute personne active ayant accès à la comptabilité.
create or replace function public.compta_notify_contacts() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not (public.has_perm('compta') or public.has_perm('recouvrement')) then raise exception 'forbidden'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('user_id', a.user_id, 'name', a.full_name, 'phone', a.phone,
             'dg', 'dg' = any(coalesce(public._postes(a.user_id), '{}'::text[]))))
      from public.admins a
     where a.active and a.phone is not null and a.phone <> ''
       and ('dg' = any(coalesce(public._postes(a.user_id), '{}'::text[]))
            or exists (select 1 from unnest(public._eff_perms(a.user_id)) h where h = '*' or h = 'compta' or starts_with(h, 'compta.'))
         )
  ), '[]'::jsonb);
end $$;
revoke execute on function public.compta_notify_contacts() from public, anon;
grant execute on function public.compta_notify_contacts() to authenticated;
