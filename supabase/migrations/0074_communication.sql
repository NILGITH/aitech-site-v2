-- Module Communication : les pages et publications existantes (social_accounts, social_posts) deviennent accessibles
-- avec l'autorisation « communication », en plus de « taches » (espace équipe). Historique des calendriers importés.
create table if not exists public.social_imports (
  id uuid primary key default gen_random_uuid(),
  file_name text not null,
  posts_count int not null default 0,
  pages text[] not null default '{}',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.social_posts add column if not exists import_id uuid references public.social_imports(id) on delete set null;
create index if not exists social_posts_import on public.social_posts (import_id);
alter table public.social_imports enable row level security;
drop policy if exists "social_imports all" on public.social_imports;
create policy "social_imports all" on public.social_imports for all
  using (public.has_perm('communication') or public.has_perm('taches_equipe'))
  with check (public.has_perm('communication') or public.has_perm('taches_equipe'));

drop policy if exists "social_accounts read" on public.social_accounts;
drop policy if exists "social_accounts write" on public.social_accounts;
create policy "social_accounts read" on public.social_accounts for select using (public.has_perm('taches') or public.has_perm('communication'));
create policy "social_accounts write" on public.social_accounts for all
  using (public.has_perm('taches_equipe') or public.has_perm('communication'))
  with check (public.has_perm('taches_equipe') or public.has_perm('communication'));

drop policy if exists "social_posts read" on public.social_posts;
drop policy if exists "social_posts write" on public.social_posts;
drop policy if exists "social_posts update" on public.social_posts;
drop policy if exists "social_posts delete" on public.social_posts;
create policy "social_posts read" on public.social_posts for select using (public.has_perm('taches') or public.has_perm('communication'));
create policy "social_posts write" on public.social_posts for insert with check (public.has_perm('taches') or public.has_perm('communication'));
create policy "social_posts update" on public.social_posts for update
  using (public.has_perm('taches') or public.has_perm('communication')) with check (public.has_perm('taches') or public.has_perm('communication'));
create policy "social_posts delete" on public.social_posts for delete using (public.has_perm('taches_equipe') or public.has_perm('communication'));
