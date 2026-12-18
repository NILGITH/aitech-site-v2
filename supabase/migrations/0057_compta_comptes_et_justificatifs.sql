-- Comptabilité : chaque encaissement entre dans un compte, chaque dépense payée sort d'un compte, pièces justificatives.
alter table public.acc_payments add column if not exists files jsonb not null default '[]'::jsonb;
alter table public.acc_expenses add column if not exists files jsonb not null default '[]'::jsonb;
alter table public.acc_payments drop constraint if exists acc_payments_account_id_fkey;
alter table public.acc_payments add constraint acc_payments_account_id_fkey foreign key (account_id) references public.acc_accounts(id) on delete restrict;
alter table public.acc_expenses drop constraint if exists acc_expenses_account_id_fkey;
alter table public.acc_expenses add constraint acc_expenses_account_id_fkey foreign key (account_id) references public.acc_accounts(id) on delete restrict;
alter table public.acc_payments drop constraint if exists acc_payments_account_required;
alter table public.acc_payments add constraint acc_payments_account_required check (account_id is not null) not valid;
alter table public.acc_expenses drop constraint if exists acc_expenses_account_required;
alter table public.acc_expenses add constraint acc_expenses_account_required check (status = 'a_payer' or account_id is not null) not valid;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('compta-pj', 'compta-pj', false, 10485760,
  array['image/jpeg','image/png','image/webp','application/pdf']) on conflict (id) do nothing;
drop policy if exists "compta pj lecture" on storage.objects;
drop policy if exists "compta pj ajout" on storage.objects;
drop policy if exists "compta pj suppression" on storage.objects;
create policy "compta pj lecture" on storage.objects for select to authenticated using (bucket_id = 'compta-pj' and public.has_perm('compta'));
create policy "compta pj ajout" on storage.objects for insert to authenticated with check (bucket_id = 'compta-pj' and public.has_perm('compta'));
create policy "compta pj suppression" on storage.objects for delete to authenticated using (bucket_id = 'compta-pj' and public.has_perm('compta'));
