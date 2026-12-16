-- Remise par ligne de devis / proforma : en pourcentage ou en montant (FCFA).
alter table public.quote_items
  add column if not exists discount_type text check (discount_type in ('pct','amount')),
  add column if not exists discount_value numeric not null default 0 check (discount_value >= 0);
