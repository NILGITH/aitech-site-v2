-- CRM : réglages de la prospection automatique et demandes de (re)lancement / mise à jour
create table if not exists public.crm_search_settings (
  id int primary key default 1 check (id = 1),
  enabled boolean not null default true,
  networks text[] not null default '{web,linkedin,facebook}',
  targets text[] not null default '{entreprises,particuliers,marches,evenements,recrutements}',
  keywords text not null default '',
  max_per_day int not null default 8 check (max_per_day between 1 and 20),
  updated_at timestamptz not null default now(), updated_by text
);
insert into public.crm_search_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.crm_search_runs (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'recherche' check (kind in ('recherche','mise_a_jour','les_deux')),
  status text not null default 'demandee' check (status in ('demandee','en_cours','terminee','echec')),
  trigger_by text not null default 'planifie',
  requested_at timestamptz not null default now(),
  started_at timestamptz, finished_at timestamptz,
  added int not null default 0, updated int not null default 0,
  summary text
);
create index if not exists crm_search_runs_idx on public.crm_search_runs (requested_at desc);

alter table public.crm_search_settings enable row level security;
alter table public.crm_search_runs enable row level security;
drop policy if exists "crm_set voir" on public.crm_search_settings;
drop policy if exists "crm_set ecrire" on public.crm_search_settings;
drop policy if exists "crm_runs voir" on public.crm_search_runs;
drop policy if exists "crm_runs demander" on public.crm_search_runs;
create policy "crm_set voir" on public.crm_search_settings for select to authenticated using (public.has_perm('commercial.prospection.voir') or public.has_perm('commercial.pipeline.voir'));
create policy "crm_set ecrire" on public.crm_search_settings for update to authenticated using (public.has_perm('commercial.prospection.modifier')) with check (public.has_perm('commercial.prospection.modifier'));
create policy "crm_runs voir" on public.crm_search_runs for select to authenticated using (public.has_perm('commercial.prospection.voir') or public.has_perm('commercial.pipeline.voir'));
create policy "crm_runs demander" on public.crm_search_runs for insert to authenticated with check (status = 'demandee' and (public.has_perm('commercial.pipeline.modifier') or public.has_perm('commercial.prospection.modifier')));
