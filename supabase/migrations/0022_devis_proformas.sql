-- Demandes de devis enrichies + devis (offre technique et financière) et proformas
alter table public.quote_requests
  add column if not exists client_type text check (client_type in ('entreprise', 'particulier')),
  add column if not exists service text,
  add column if not exists prestations text[];

create table if not exists public.quotes (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('devis', 'proforma')),
  number text not null unique,
  request_id uuid references public.quote_requests(id) on delete set null,
  parent_id uuid references public.quotes(id) on delete set null,
  token text not null unique default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  status text not null default 'brouillon' check (status in ('brouillon', 'envoye', 'accepte', 'refuse', 'expire')),
  client_type text not null default 'entreprise' check (client_type in ('entreprise', 'particulier')),
  client_name text not null,
  contact_name text,
  email text,
  phone text,
  subject text,
  intro text,
  sections jsonb not null default '[]'::jsonb,
  validity_days integer not null default 30,
  delivery text,
  payment_terms text not null default '100 % à la commande',
  notes text,
  tva_rate numeric not null default 0 check (tva_rate >= 0 and tva_rate <= 100),
  issued_on date not null default current_date,
  sent_at timestamptz,
  sent_via text,
  viewed_at timestamptz,
  accepted_at timestamptz,
  accepted_by text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists quotes_request_idx on public.quotes (request_id);
create index if not exists quotes_parent_idx on public.quotes (parent_id);

create table if not exists public.quote_items (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes(id) on delete cascade,
  position integer not null default 0,
  qty numeric not null default 1 check (qty >= 0),
  designation text not null,
  spec text,
  unit_price numeric check (unit_price is null or unit_price >= 0),
  offered boolean not null default false,
  period text
);
create index if not exists quote_items_quote_idx on public.quote_items (quote_id, position);

alter table public.quotes enable row level security;
alter table public.quote_items enable row level security;
create policy "quotes devis all" on public.quotes for all using (public.has_perm('devis')) with check (public.has_perm('devis'));
create policy "quote_items devis all" on public.quote_items for all using (public.has_perm('devis')) with check (public.has_perm('devis'));

-- Numéro : AI-MOND 001/0923-2026 (proforma) ou DV-MOND 001/0923-2026 (devis) = préfixe, ordre du client, mois+jour, année.
create or replace function public._quote_number(p_kind text, p_client text) returns text
language sql stable security definer set search_path = public as $$
  with pre as (
    select coalesce(nullif(left(regexp_replace(upper(translate(split_part(trim(coalesce(p_client, '')), ' ', 1), 'àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ', 'aaaeeeeiioouuucAAAEEEEIIOOUUUC')), '[^A-Z0-9]', '', 'g'), 4), ''), 'CLNT') p
  )
  select (case when p_kind = 'devis' then 'DV' else 'AI' end) || '-' || pre.p || ' ' ||
    lpad((select count(*) + 1 from public.quotes q where q.kind = p_kind and q.number like (case when p_kind = 'devis' then 'DV' else 'AI' end) || '-' || pre.p || ' %')::text, 3, '0') ||
    '/' || to_char(current_date, 'MMDD') || '-' || to_char(current_date, 'YYYY')
  from pre;
$$;

create or replace function public.quote_next_number(p_kind text, p_client text) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_perm('devis') then raise exception 'forbidden'; end if;
  return public._quote_number(p_kind, p_client);
end $$;

-- Lecture publique d'un document envoyé, par son lien secret.
create or replace function public.quote_public(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare q public.quotes; r jsonb;
begin
  select * into q from public.quotes where token = p_token and status <> 'brouillon';
  if not found then return null; end if;
  if q.viewed_at is null then update public.quotes set viewed_at = now() where id = q.id; end if;
  select to_jsonb(q) - 'token' - 'created_by' - 'request_id' - 'parent_id' || jsonb_build_object('items', coalesce((select jsonb_agg(to_jsonb(i) - 'quote_id' order by i.position) from public.quote_items i where i.quote_id = q.id), '[]'::jsonb)) into r;
  return r;
end $$;

-- « Bon pour accord » donné par le client depuis le lien.
create or replace function public.quote_accept(p_token text, p_name text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update public.quotes set status = 'accepte', accepted_at = now(), accepted_by = left(coalesce(nullif(trim(p_name), ''), 'Client'), 120), updated_at = now()
  where token = p_token and status = 'envoye';
  return found;
end $$;

grant execute on function public.quote_public(text) to anon, authenticated;
grant execute on function public.quote_accept(text, text) to anon, authenticated;
grant execute on function public.quote_next_number(text, text) to authenticated;
