-- Espace commercial AITECH uniquement (Kkiapay exclu) : pipeline de pistes, prospection réseaux sociaux, veille concurrentielle (droit : commercial)
create table if not exists public.crm_leads (
  id uuid primary key default gen_random_uuid(),
  ext_ref text unique,
  name text not null check (char_length(name) between 2 and 300),
  kind text not null default 'entreprise' check (kind in ('marche_public','entreprise','startup','evenement','recrutement','veille')),
  status text not null default 'a_contacter' check (status in ('a_contacter','brouillon','envoye','a_relancer','repondu','gagne','clos')),
  deadline date,
  followup_on date,
  contact_name text, contact_email text, contact_phone text, source_url text,
  note text,
  owner_id uuid references auth.users(id) on delete set null,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_leads_status_idx on public.crm_leads (status, followup_on);
create table if not exists public.crm_activities (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.crm_leads(id) on delete cascade,
  kind text not null default 'note' check (kind in ('note','statut','tache','email','appel')),
  body text not null,
  by_name text,
  created_at timestamptz not null default now()
);
create index if not exists crm_activities_lead_idx on public.crm_activities (lead_id, created_at desc);
create table if not exists public.crm_prospects (
  id uuid primary key default gen_random_uuid(),
  name text not null, platform text, profile_url text, contact_name text, note text,
  status text not null default 'a_contacter' check (status in ('a_contacter','contacte','discussion','converti','perdu')),
  followup_on date, owner_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.crm_competitors (
  id uuid primary key default gen_random_uuid(),
  name text not null unique, side text not null default 'aitech' check (side = 'aitech'), role text,
  summary text, threat text, signal text, signal_on date, updated_at timestamptz not null default now()
);
alter table public.crm_leads enable row level security;
alter table public.crm_activities enable row level security;
alter table public.crm_prospects enable row level security;
alter table public.crm_competitors enable row level security;
do $$ declare t text; begin
  foreach t in array array['crm_leads','crm_prospects'] loop
    execute format('drop policy if exists "%1$s voir" on public.%1$s', t);
    execute format('drop policy if exists "%1$s ecrire" on public.%1$s', t);
    execute format('create policy "%1$s voir" on public.%1$s for select to authenticated using (public.has_perm(%2$L))', t, case t when 'crm_leads' then 'commercial.pipeline.voir' else 'commercial.prospection.voir' end);
    execute format('create policy "%1$s ecrire" on public.%1$s for all to authenticated using (public.has_perm(%2$L)) with check (public.has_perm(%2$L))', t, case t when 'crm_leads' then 'commercial.pipeline.modifier' else 'commercial.prospection.modifier' end);
  end loop;
end $$;
drop policy if exists "crm_activities voir" on public.crm_activities;
drop policy if exists "crm_activities ecrire" on public.crm_activities;
create policy "crm_activities voir" on public.crm_activities for select to authenticated using (public.has_perm('commercial.pipeline.voir'));
create policy "crm_activities ecrire" on public.crm_activities for insert to authenticated with check (public.has_perm('commercial.pipeline.modifier'));
drop policy if exists "crm_competitors voir" on public.crm_competitors;
drop policy if exists "crm_competitors ecrire" on public.crm_competitors;
create policy "crm_competitors voir" on public.crm_competitors for select to authenticated using (public.has_perm('commercial.veille.voir'));
create policy "crm_competitors ecrire" on public.crm_competitors for all to authenticated using (public.has_perm('commercial.veille.modifier')) with check (public.has_perm('commercial.veille.modifier'));

-- Droits : profil commercial et responsable commercial/marketing (la direction générale a déjà tout).
update public.roles set permissions = (select array(select distinct unnest(permissions || array['commercial']))) where poste in ('commercial','resp_com') and not ('commercial' = any(permissions));

-- Pistes déjà suivies dans le hub « Direction Commerciale » (reprise au 17/12/2026).
insert into public.crm_leads (ext_ref, name, kind, status, deadline, note) values
('asapsu-ami-001-2026','ASAPSU — AMI N° 001/2026, base de fournisseurs (lots 2 et 3 : matériel, maintenance, câblage)','marche_public','brouillon','2026-12-24'::date,'Dossier complet par lot à déposer avant le 24/12 à 12h (Educarriere affiche le 27/12).'),
('bceao-hpac-0163-2026','BCEAO — AO/Z00/DBA/0163/2026 (migration de la solution d''impression HPAC, maintenance)','marche_public','brouillon','2027-01-20'::date,'Éligibilité à confirmer.'),
('coso-ouest-specialiste-it','Projet COSO-Ouest (Banque mondiale) — spécialiste informatique et digitalisation','recrutement','brouillon',null::date,'Appui infrastructure, cybersécurité, données.'),
('cnps-im2s-transfo-num','IPS-CNPS — Transformation numérique de l''IM2S (appel d''offres ouvert)','marche_public','brouillon','2026-12-30'::date,'Limite 30/12 à 12h, à confirmer dans le PDF de l''avis.'),
('siade-2027','SIADE 2027 — IA, Défense et Espace, 18-20/03/2027, Abidjan','evenement','brouillon','2027-03-18'::date,'Stand ou atelier cybersécurité.'),
('emaci-repertoire-2027','EMACI (Entrepôts Maliens en CI, Vridi) — répertoire fournisseurs 2027','marche_public','clos',null::date,'Pas de brouillon : appeler le 27 21 75 42 40, dépôt physique.'),
('pa-psgouv-pso26111934671','PA-PSGOUV (Emploi des Jeunes) — PSO26111934671 (fourniture informatique)','marche_public','brouillon','2026-12-24'::date,null),
('yamoussoukro-aoo26113034960','Commune de Yamoussoukro — AOO26113034960 (fourniture informatique)','marche_public','brouillon','2027-01-08'::date,null),
('aej-aoo26111734631','Agence Emploi Jeunes — AOO26111734631 (fourniture informatique, 2e avis)','marche_public','brouillon','2027-01-08'::date,null),
('abidjan-tech-festival-2027','Abidjan Tech Festival 2027 (MINDICI) — 22-23/01/2027, Parc des Expositions','evenement','brouillon','2027-01-22'::date,'Contact : expo@mindici.net. Stand ou intervention.'),
('abidjan-blockchain-days-2027','Abidjan Blockchain Days 2027 (ABDAYS) — 29-30/01/2027, thème « Paiements digitaux »','evenement','brouillon','2027-01-29'::date,'Contact : abidjanblockchaindays@gmail.com.'),
('celpaid-helpdesk','Celpaid Finances SA — recrutement Help Desk (42 agences)','recrutement','brouillon',null::date,'Support, réseau, sécurité ; fait aussi du paiement marchand.'),
('bceao-cb-dao-z02-sgcb-11-2026','BCEAO / Commission bancaire — DAO/Z02/SGCB/11/2026 (audit des outils de supervision)','marche_public','brouillon','2027-01-29'::date,'Audit SI, plutôt en groupement.'),
('aej-aoo26111734626','Agence Emploi Jeunes — AOO26111734626 (fourniture informatique)','marche_public','brouillon','2027-01-11'::date,null),
('novasend-rssi','NovaSend — recrutement d''un RSSI','recrutement','brouillon',null::date,'À arbitrer.'),
('djogana-pay','DJOGANA Pay (Peya Pay) — établissement de monnaie électronique','entreprise','clos',null::date,'Sans suite pour l''instant : contact à identifier.'),
('apif-paca-formation-fintechs','APIF-CI / PACA-CI — formation des fintechs (17-18/12)','evenement','brouillon','2026-12-18'::date,'Appeler le 27 20 20 08 45.'),
('sonapie-aoo26101332141','SONAPIE — AOO26101332141 (équipements informatiques)','marche_public','clos','2026-12-15'::date,'Échéance atteinte, brouillon jamais envoyé.'),
('esatic-aoo26082029028','ESATIC — AOO26082029028 (matériel informatique)','marche_public','brouillon','2026-12-18'::date,'Clôture le 18/12 : à abandonner sauf dossier prêt.'),
('cabinet-gehant','Cabinet GEHANT — développeur web/mobile, automatisation et IA','recrutement','clos',null::date,'Contact : info@gehant.net. Sans suite pour l''instant.'),
('twyford-manager-it','TWYFORD INTERNATIONAL CI — Manager IT (usine d''Alépé)','recrutement','brouillon','2026-12-15'::date,'Offre close, accroche à adapter. Infra, vidéosurveillance, maintenance.'),
('ghostech-g-tech-summit','Ghostech — G-TECH SUMMIT 2026 (18-19/12)','evenement','brouillon','2026-12-18'::date,'Places affichées complètes : envoyer ou abandonner.'),
('giz-ao-7000022287','GIZ Côte d''Ivoire — AO#7000022287 (matériel informatique et audiovisuel)','marche_public','repondu','2026-10-01'::date,'Dossier DAO reçu, dépôt non confirmé.'),
('expertise-france-26-aoo-f014','Expertise France — accord-cadre 26-AOO-F014 (matériels et équipements informatiques)','marche_public','repondu','2026-09-15'::date,'Lien de retrait fourni, dépôt non confirmé.'),
('guiberoua-aoo26060426739','Mairie de Guibéroua — AOO26060426739 (matériels informatiques)','marche_public','clos','2026-09-03'::date,'Échéance dépassée, échec d''envoi.'),
('aigf-aoo26072428151','AIGF — AOO26072428151 (détection/localisation terminaux Starlink)','marche_public','repondu','2026-09-11'::date,'Accusé de réception DGMP, dépôt à confirmer.'),
('min-sante-telemedecine','Ministère de la Santé — application de télémédecine (Boundiali/Ferkessédougou/Tengrela)','marche_public','clos','2026-09-02'::date,'Échéance dépassée.'),
('ipa-ci-rfp-ci005','IPA Côte d''Ivoire — RFP CI005 (DPO)','marche_public','repondu','2026-08-17'::date,'Dossier reçu, date limite dépassée.'),
('elite-interim-resp-info','Elite Intérim — Responsable Informatique (pétrole et gaz onshore)','recrutement','a_relancer',null::date,'Brouillon du 14/09 non envoyé (doublon à nettoyer).'),
('mondial-sarl-norima','Mondial SARL / Restaurant NORIMA','entreprise','repondu',null::date,'Client actif (diagnostic IT) : accord client, suivi manuel requis.'),
('oneci-marche-61-2026','ONECI — Marché n°61/2026','marche_public','repondu',null::date,'Courrier physique requis.'),
('dekko-group','DEKKO Group SA','entreprise','a_relancer',null::date,'Cybersécurité. Brouillon du 14/09 non envoyé.'),
('blitt-capital','Blitt Capital Management & Consulting','entreprise','a_relancer',null::date,'Cybersécurité et infra. Brouillon du 14/09 non envoyé.'),
('bceao-ao-z00-dba-122-2026','BCEAO — AO/Z00/DBA/122/2026 (clarification)','marche_public','a_relancer',null::date,'3e message du 14/09 non envoyé (doublon à nettoyer).'),
('cdc-ci-paes-2026','CDC-CI Capital / PAES 2026 (150 startups)','startup','a_relancer',null::date,'Brouillon du 14/09 non envoyé (doublon à nettoyer).'),
('afrex-group-resp-it','AFREX GROUP — Responsable IT et Digital','recrutement','repondu',null::date,'Accusé de réception (18/08).'),
('min-numerique-ivoire-tech','Ministère du Numérique — Ivoire Tech Next15 / Scale Up (F2IT)','evenement','a_relancer',null::date,'Brouillon du 14/09 sans objet (lauréats annoncés le 04/11).'),
('district-abidjan-aoo26040224586','District Autonome d''Abidjan — AOO26040224586','marche_public','repondu',null::date,'Accusé de réception.'),
('ayewo','Ayewo (scoring crédit IA)','startup','clos',null::date,'Sans suite : contact manquant.'),
('prix-alassane-ouattara-2026','Prix Alassane Ouattara — Jeunes Entrepreneurs Émergents 2026','evenement','clos',null::date,'Sans suite : contact manquant.'),
('impact-ia-2026','IMPACT IA 2026 — Assises nationales IA (9-11/09)','evenement','clos',null::date,'Sans suite : contact manquant.'),
('admna-2026','ADMNA 2026 — Awards Digital et Médias Numériques d''Afrique (PNCI)','evenement','clos','2026-12-17'::date,'Contact : contact@pnci.ci, 27 25 99 42 58.'),
('kaydan-passi','Kaydan Technology Abidjan — 1er agrément PASSI de CI (ANSSI)','veille','clos',null::date,'Veille : pas d''action commerciale directe.')
on conflict (ext_ref) do nothing;
update public.crm_leads set followup_on = date '2026-12-21' where status = 'a_relancer' and followup_on is null;

insert into public.crm_competitors (name, side, role, summary, threat, signal, signal_on) values
('Kaydan Technology (Abidjan)','aitech','Nouvel entrant certifié','Cybersécurité, data/IA, infrastructure, télécoms, datacenters. Premier agrément PASSI de Côte d''Ivoire délivré par l''ANSSI le 09/09/2026.','Relève la barre de crédibilité attendue (agréments) face aux clients institutionnels.',null,null),
('Talentys (CI et Cybersecurity)','aitech','Leader marché ivoirien','Centaines de projets en Afrique, filiales à Abidjan, SOC basé en Côte d''Ivoire.','Taille et références installées sur les gros comptes.',null,null),
('AGILLY','aitech','Partenaire IBM','Cybersécurité cloud (endpoint, réseau, SIEM), services managés depuis 2015.',null,null,null),
('ELITE CI Consulting','aitech','SOC local','Créée en 2011, centre d''opérations de sécurité à Abidjan depuis 2019.',null,null,null),
('SGCI ESN','aitech','Généraliste conseil IT','Plus de 23 ans d''expertise : cybersécurité, audit informatique, formation, digitalisation.','S''adosse à un partenaire international sur les appels d''offres cybersécurité.','Protocole d''accord SGCI × ITSEC annoncé le 12/10/2026.','2026-10-12'),
('Full IT','aitech','Transformation numérique','Cybersécurité, IA, Business Intelligence, formation.',null,null,null),
('KM Consulting','aitech','Cabinet pluridisciplinaire','Conseil stratégique, expertise comptable et cybersécurité : mêmes PME et cabinets qu''AITECH.',null,null,null),
('Cybastion (avec Cisco)','aitech','Hors liste — à surveiller','Centre de cybersécurité inauguré à Marcory le 05/11/2026, à vocation régionale.','Un acteur de plus sur l''offre cybersécurité.','Inauguration du 05/11/2026.','2026-11-05')
on conflict (name) do nothing;
