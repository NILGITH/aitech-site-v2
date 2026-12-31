-- Pièces jointes des courriers : fichiers déposés dans l'éditeur, joints à l'e-mail avec le courrier en PDF
alter table public.letters add column if not exists files jsonb not null default '[]'::jsonb;

insert into storage.buckets (id, name, public, file_size_limit)
values ('courriers-pj', 'courriers-pj', false, 8388608)
on conflict (id) do update set public = false, file_size_limit = 8388608;

drop policy if exists "courriers pj lecture" on storage.objects;
drop policy if exists "courriers pj ajout" on storage.objects;
drop policy if exists "courriers pj suppression" on storage.objects;
create policy "courriers pj lecture" on storage.objects for select to authenticated
  using (bucket_id = 'courriers-pj' and (public.has_perm('courriers') or public.has_perm('courriers_valider')));
create policy "courriers pj ajout" on storage.objects for insert to authenticated
  with check (bucket_id = 'courriers-pj' and (public.has_perm('courriers') or public.has_perm('courriers_valider')));
create policy "courriers pj suppression" on storage.objects for delete to authenticated
  using (bucket_id = 'courriers-pj' and (public.has_perm('courriers') or public.has_perm('courriers_valider')));
