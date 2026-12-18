-- CRM : brouillons d'e-mails de prospection, modifiables puis envoyés d'un clic, avec copies
create table if not exists public.crm_emails (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.crm_leads(id) on delete set null,
  to_name text, to_email text, cc_emails text[] not null default '{}',
  subject text not null default '', body text not null default '',
  status text not null default 'brouillon' check (status in ('brouillon','envoye','echec')),
  origin text not null default 'manuel' check (origin in ('manuel','ia','import')),
  error text, sent_at timestamptz, sent_by uuid, created_by uuid,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists crm_emails_status_idx on public.crm_emails (status, created_at desc);
alter table public.crm_emails enable row level security;
drop policy if exists "crm_emails voir" on public.crm_emails;
drop policy if exists "crm_emails ecrire" on public.crm_emails;
create policy "crm_emails voir" on public.crm_emails for select to authenticated using (public.has_perm('commercial.mails.voir'));
create policy "crm_emails ecrire" on public.crm_emails for all to authenticated using (public.has_perm('commercial.mails.modifier')) with check (public.has_perm('commercial.mails.modifier'));
