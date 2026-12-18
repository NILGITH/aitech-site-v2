-- CRM : une piste clôturée n'est plus modifiable ; elle peut seulement être archivée
alter table public.crm_leads add column if not exists archived_at timestamptz;
create index if not exists crm_leads_archived_idx on public.crm_leads (archived_at);

create or replace function public.crm_lead_verrou() returns trigger language plpgsql as $$
begin
  if (old.status = 'clos' or old.archived_at is not null)
     and not (old.archived_at is null and new.archived_at is not null and new.status = old.status) then
    raise exception 'Piste clôturée : elle n''est plus modifiable (seul l''archivage est possible).' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists crm_lead_verrou on public.crm_leads;
create trigger crm_lead_verrou before update on public.crm_leads for each row execute function public.crm_lead_verrou();
