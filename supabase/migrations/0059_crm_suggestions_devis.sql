-- CRM : pistes proposées par les IA (à valider), étapes de suivi jusqu'au devis, traçabilité piste → devis/proforma → facture
alter table public.crm_leads drop constraint if exists crm_leads_status_check;
alter table public.crm_leads add constraint crm_leads_status_check check (status in ('propose','a_contacter','brouillon','envoye','a_relancer','repondu','qualifie','proposition','gagne','clos'));
alter table public.crm_leads add column if not exists origin text not null default 'manuel' check (origin in ('manuel','ia','import'));
alter table public.crm_leads add column if not exists origin_detail text;
alter table public.crm_leads add column if not exists quote_id uuid references public.quotes(id) on delete set null;
alter table public.crm_prospects drop constraint if exists crm_prospects_status_check;
alter table public.crm_prospects add constraint crm_prospects_status_check check (status in ('propose','a_contacter','contacte','discussion','converti','perdu'));
alter table public.crm_prospects add column if not exists origin text not null default 'manuel' check (origin in ('manuel','ia','import'));
alter table public.crm_prospects add column if not exists origin_detail text;
update public.crm_leads set origin = 'import' where ext_ref is not null;

-- Devis accepté par le client → la piste liée passe en « Gagné » (traçabilité automatique)
create or replace function public.crm_quote_won() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'accepte' and old.status is distinct from 'accepte' then
    update public.crm_leads set status = 'gagne', followup_on = null, updated_at = now() where quote_id = new.id and status <> 'gagne';
    insert into public.crm_activities (lead_id, kind, body, by_name) select id, 'statut', 'Devis accepté par le client : piste gagnée.', 'Système' from public.crm_leads where quote_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists crm_quote_won on public.quotes;
create trigger crm_quote_won after update of status on public.quotes for each row execute function public.crm_quote_won();
