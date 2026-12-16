-- Titre du devis modifiable + modèle « formation ».
alter table public.quotes drop constraint if exists quotes_model_check;
alter table public.quotes add constraint quotes_model_check check (model in ('materiel', 'projet', 'service', 'formation', 'proforma'));
alter table public.quotes add column if not exists doc_title text;
