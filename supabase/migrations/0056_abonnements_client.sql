-- Rattacher un abonnement à un client (par son nom).
alter table public.subscriptions add column if not exists client_name text check (client_name is null or char_length(client_name) <= 160);
create index if not exists subscriptions_client_idx on public.subscriptions (client_name) where client_name is not null;
