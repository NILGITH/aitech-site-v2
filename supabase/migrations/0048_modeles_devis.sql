-- Modèles de devis : matériel (fiches techniques), projet (offre technique), service (abonnement), proforma.
alter table public.quotes add column if not exists model text not null default 'projet';
alter table public.quotes drop constraint if exists quotes_model_check;
alter table public.quotes add constraint quotes_model_check check (model in ('materiel', 'projet', 'service', 'proforma'));
update public.quotes set model = 'proforma' where kind = 'proforma' and model <> 'proforma';
alter table public.quote_items add column if not exists sheet text;
