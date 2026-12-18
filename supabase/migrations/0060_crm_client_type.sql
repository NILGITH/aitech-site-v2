alter table public.crm_leads add column if not exists client_type text not null default 'entreprise' check (client_type in ('entreprise','particulier'));
alter table public.crm_prospects add column if not exists client_type text not null default 'entreprise' check (client_type in ('entreprise','particulier'));
