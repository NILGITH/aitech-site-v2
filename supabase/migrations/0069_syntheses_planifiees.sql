-- Synthèses produites par les tâches planifiées, lues dans la plateforme au lieu d'être envoyées par e-mail :
--  · CRM : « Agenda Tech/Digital/Startup Abidjan » et « Brief commercial AITECH » (réservé à ceux qui voient le CRM)
--  · Espace de chaque personne : « Préparation de vos réunions » (visible par la seule personne concernée)
-- Le contenu est du Markdown (rendu sans HTML brut côté application). L'écriture se fait par les tâches planifiées
-- (connexion d'administration de la base) ; aucune personne connectée ne peut écrire ici.

create or replace function public.my_email() returns text
language sql stable security definer set search_path = public as $$
  select lower(coalesce(a.email, (select u.email from auth.users u where u.id = a.user_id)))
  from public.admins a where a.user_id = auth.uid() and a.active;
$$;
revoke all on function public.my_email() from public, anon;
grant execute on function public.my_email() to authenticated;

create table if not exists public.crm_digests (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('agenda_evenements','brief_commercial')),
  day date not null default current_date,
  title text not null,
  body text not null,
  created_at timestamptz not null default now(),
  unique (kind, day)
);
create index if not exists crm_digests_idx on public.crm_digests (kind, day desc);
alter table public.crm_digests enable row level security;
drop policy if exists "crm_digests voir" on public.crm_digests;
create policy "crm_digests voir" on public.crm_digests for select to authenticated
  using (public.has_perm('commercial'));

create table if not exists public.meeting_preps (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  day date not null default current_date,
  title text not null,
  body text not null,
  nb_meetings int not null default 0,
  created_at timestamptz not null default now(),
  unique (email, day)
);
create index if not exists meeting_preps_idx on public.meeting_preps (email, day desc);
alter table public.meeting_preps enable row level security;
drop policy if exists "meeting_preps voir le mien" on public.meeting_preps;
create policy "meeting_preps voir le mien" on public.meeting_preps for select to authenticated
  using (lower(email) = public.my_email());
