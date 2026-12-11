-- Calendrier éditorial T1 2027 (AITECH CI et HR Talents Partners) : champs détaillés et responsable.
alter table public.social_posts add column if not exists post_time text;
alter table public.social_posts add column if not exists networks text;
alter table public.social_posts add column if not exists pillar text;
alter table public.social_posts add column if not exists hook text;
alter table public.social_posts add column if not exists cta text;
alter table public.social_posts add column if not exists visual_brief text;
alter table public.social_posts add column if not exists hashtags text;
alter table public.social_posts add column if not exists kpi text;
create unique index if not exists social_posts_unique on public.social_posts (account_id, day, theme);

update public.social_accounts set name = 'AITECH CI' where own and name = 'AITECH Côte d''Ivoire';
insert into public.social_accounts (name, own, networks, note)
select 'HR Talents Partners', true, array['LinkedIn','Facebook'], 'Page de recrutement : LinkedIn en priorité, Facebook pour les offres grand public.'
where not exists (select 1 from public.social_accounts where name = 'HR Talents Partners');
