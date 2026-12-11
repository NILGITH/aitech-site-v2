-- Tâches types des 4 nouveaux postes (propositions tirées du plan stratégique 2027-2031, à valider par la direction) + suivi des réseaux sociaux.
insert into public.task_templates (poste, freq, days, month_rule, time_slot, title, detail, deliverable, indicator, tool, optional, position)
select * from (values
 ('resp_com','quotidien',null,null,'08:30','Point pipeline HubSpot : relancer les devis et prospects en attente','Proposition à valider. Plan d''action n°13 et 15 : 100 % des prospects saisis, relances planifiées.','Pipeline à jour','Relances faites','HubSpot',false,1),
 ('resp_com','quotidien',null,null,'10:00','Rendez-vous ou appels clients et prospects (objectif 2 rendez-vous par jour)','Proposition à valider. Programme terrain du plan d''action n°15.','Compte rendu dans HubSpot','Rendez-vous réalisés','HubSpot / téléphone',false,2),
 ('resp_com','quotidien',null,null,'16:00','Coordonner les commerciaux terrain et la communication digitale','Proposition à valider. Arbitrer les priorités du jour et débloquer les devis.','Priorités du lendemain','Devis envoyés','WhatsApp',false,3),
 ('resp_com','semaine','1',null,'08:30','Réunion hebdomadaire commerciale (lundi) : pipeline, objectifs, blocages','Proposition à valider. Rituel hebdomadaire de pilotage.','Compte rendu','Réunion tenue','Réunion',false,4),
 ('resp_com','semaine','5',null,'15:00','Revue de la semaine : devis envoyés, signés, appels d''offres en cours','Proposition à valider.','Bilan commercial de la semaine','Taux de transformation','HubSpot',false,5),
 ('resp_com','mensuel',null,'mois',null,'Préparer la réponse à un appel d''offres (1 par mois) et la revue des comptes clients','Proposition à valider. Plan d''action n°19 et 21.','Dossier déposé','Appels d''offres répondus','SIGOMAP',false,6),
 ('community','quotidien',null,null,'09:00','Publier le contenu du jour selon le calendrier éditorial (LinkedIn, Facebook, WhatsApp, TikTok)','Proposition à valider. Voir « Réseaux sociaux » pour le calendrier et le suivi.','Publication en ligne','Publications du jour faites','Réseaux sociaux',false,1),
 ('community','quotidien',null,null,'11:00','Répondre aux commentaires et messages de toutes les pages gérées','Proposition à valider. Délai de réponse inférieur à 24 h.','Messages traités','Délai de réponse','Réseaux sociaux',false,2),
 ('community','quotidien',null,null,'15:00','Préparer les contenus et visuels des jours suivants','Proposition à valider.','Visuels prêts','Contenus d''avance','Canva',false,3),
 ('community','semaine','5',null,'16:00','Bilan hebdomadaire des publications : portée, engagement, contacts générés','Proposition à valider.','Bilan de la semaine','Engagement','Metricool',false,4),
 ('community','mensuel',null,'debut',null,'Valider le calendrier éditorial du mois (AITECH et clients en prestation)','Proposition à valider. Plan d''action n°34.','Calendrier validé','Calendrier prêt','Réseaux sociaux',false,5),
 ('community','mensuel',null,'fin',null,'Rapport mensuel de résultats par page et campagnes sponsorisées','Proposition à valider. Plan d''action n°32.','Rapport mensuel','Coût par contact','Metricool',false,6),
 ('admin','quotidien',null,null,'09:00','Pointer les encaissements (Mobile Money, banque, Kkiapay) et rapprocher les paiements','Proposition à valider.','Encaissements pointés','Paiements rapprochés','Banque / Kkiapay',false,1),
 ('admin','quotidien',null,null,'11:00','Relancer les créances selon l''échéancier J+7, J+15, J+30','Proposition à valider. Plan d''action n°8.','Relances envoyées','Créances relancées','E-mail / WhatsApp',false,2),
 ('admin','quotidien',null,null,'15:00','Enregistrer factures, dépenses et pièces justificatives du jour','Proposition à valider.','Écritures à jour','Pièces classées','Comptabilité',false,3),
 ('admin','semaine','1',null,'10:00','Veille des appels d''offres (SIGOMAP) et préparation du dossier administratif','Proposition à valider. Plan d''action n°20.','Opportunités listées','Opportunités détectées','SIGOMAP',false,4),
 ('admin','semaine','5',null,'15:30','Point trésorerie de la semaine : créances, dettes, prévisions de 4 semaines','Proposition à valider.','Point trésorerie','Trésorerie à 4 semaines','Tableur',false,5),
 ('admin','mensuel',null,'jour:5',null,'Publier le tableau de bord financier du mois (CA, marge, trésorerie, créances)','Proposition à valider. Plan d''action n°6 : publié le 5 de chaque mois.','Tableau de bord publié','Publié avant le 5','Tableur',false,6),
 ('admin','mensuel',null,'fin',null,'Suivi budget / réel et déclarations fiscales et sociales du mois','Proposition à valider. Plan d''action n°9 et 48.','Revue budget / réel','Écart budget','Tableur',false,7),
 ('cyber','quotidien',null,null,'09:00','Veille cybersécurité (alertes, vulnérabilités, ANSSI/ARTCI) et note aux clients concernés','Proposition à valider.','Veille du jour','Alertes traitées','Veille',false,1),
 ('cyber','quotidien',null,null,'10:30','Diagnostics flash et missions de conformité en cours','Proposition à valider. Plan d''action n°29 : offre cybersécurité et conformité.','Rapport de mission','Missions avancées','Outils d''audit',false,2),
 ('cyber','quotidien',null,null,'15:00','Rédiger les livrables : rapports d''audit, plans de remédiation, procédures','Proposition à valider.','Livrables rédigés','Livrables remis','Documents',false,3),
 ('cyber','semaine','3',null,'11:00','Point avec le commercial sur les prospects cybersécurité et les propositions à envoyer','Proposition à valider.','Propositions envoyées','Propositions cyber','HubSpot',false,4),
 ('cyber','mensuel',null,'debut',null,'Avancer la mise en conformité ARTCI d''AITECH (déclarations, correspondant données)','Proposition à valider. Plan d''action n°47.','Avancement de conformité','Conformité AITECH','ARTCI',false,5)
) as v(poste,freq,days,month_rule,time_slot,title,detail,deliverable,indicator,tool,optional,position)
where not exists (select 1 from public.task_templates where poste in ('resp_com','community','admin','cyber'));

insert into public.task_metrics (poste, label, t1, t2, t3, proof, position)
select * from (values
 ('resp_com','Devis envoyés',2,2,3,'HubSpot – transactions',1),
 ('resp_com','Rendez-vous clients ou prospects',10,10,10,'HubSpot – réunions',2),
 ('resp_com','Prospects relancés',15,15,15,'HubSpot – activités',3),
 ('community','Publications mises en ligne',3,3,3,'Réseaux sociaux – calendrier',1),
 ('community','Messages et commentaires traités',20,20,20,'Plateformes',2),
 ('community','Contacts générés par les réseaux',3,5,8,'HubSpot – nouveaux contacts',3),
 ('admin','Créances relancées',5,5,5,'Journal des relances',1),
 ('admin','Paiements pointés',15,15,15,'Banque / Kkiapay',2),
 ('cyber','Diagnostics ou missions avancés',2,3,3,'Rapports de mission',1),
 ('cyber','Propositions cybersécurité envoyées',1,1,2,'HubSpot – transactions',2)
) as v(poste,label,t1,t2,t3,proof,position)
where not exists (select 1 from public.task_metrics where poste in ('resp_com','community','admin','cyber'));

insert into public.task_indicators (poste, freq, label, target, position)
select * from (values
 ('resp_com','Quotidien','Rendez-vous clients','2',1),('resp_com','Hebdomadaire','Devis envoyés','2 à 3',2),
 ('community','Quotidien','Publications du jour faites','100 %',1),('community','Hebdomadaire','Engagement des publications','En hausse',2),
 ('admin','Quotidien','Encaissements pointés','100 %',1),('admin','Mensuel','Tableau de bord financier publié avant le 5','Oui',2),
 ('cyber','Hebdomadaire','Missions et diagnostics avancés','2 à 3',1),('cyber','Mensuel','Conformité ARTCI d''AITECH','Avancement',2)
) as v(poste,freq,label,target,position)
where not exists (select 1 from public.task_indicators where poste in ('resp_com','community','admin','cyber'));

insert into public.task_phase_priorities (poste, phase, label, priority, tasks, expected, position)
select * from (values
 ('resp_com',1,'Phase 1 – 14/12 – 15/01','Structurer le pipeline et lancer les premières relances','Saisir tous les prospects dans HubSpot ; relancer les devis ; préparer le kit commercial.','Pipeline complet et premiers devis signés',1),
 ('community',1,'Phase 1 – 14/12 – 15/01','Mettre en route le calendrier éditorial','Publier 3 fois par semaine ; ouvrir le suivi des pages clients ; collecter des avis.','Calendrier tenu à 100 %',1),
 ('admin',1,'Phase 1 – 14/12 – 15/01','Assainir les encaissements et les créances','Pointer les paiements ; relancer J+7, J+15, J+30 ; préparer le budget 2027.','Créances anciennes relancées',1),
 ('cyber',1,'Phase 1 – 14/12 – 15/01','Préparer l''offre cybersécurité et conformité','Cadrer le diagnostic flash ; premières propositions ; veille.','Offre prête à vendre',1)
) as v(poste,phase,label,priority,tasks,expected,position)
where not exists (select 1 from public.task_phase_priorities where poste in ('resp_com','community','admin','cyber'));

-- ---------- Réseaux sociaux : pages gérées (AITECH et clients en prestation) et calendrier éditorial suivi publication par publication.
create table if not exists public.social_accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null, own boolean not null default false, networks text[] not null default '{}', contact text, note text,
  active boolean not null default true, created_at timestamptz not null default now()
);
create table if not exists public.social_posts (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.social_accounts(id) on delete cascade,
  day date not null, network text not null default 'Facebook', format text, theme text, copy text, visual_url text,
  owner uuid references auth.users(id) on delete set null,
  status text not null default 'planifie' check (status in ('planifie','redaction','a_valider','valide','publie','annule')),
  published_at timestamptz, post_url text, reach int, engagement int, note text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists social_posts_day on public.social_posts (day);
create index if not exists social_posts_account on public.social_posts (account_id, day);
alter table public.social_accounts enable row level security;
alter table public.social_posts enable row level security;
drop policy if exists "social_accounts read" on public.social_accounts;
drop policy if exists "social_accounts write" on public.social_accounts;
create policy "social_accounts read" on public.social_accounts for select using (public.has_perm('taches'));
create policy "social_accounts write" on public.social_accounts for all using (public.has_perm('taches_equipe')) with check (public.has_perm('taches_equipe'));
drop policy if exists "social_posts read" on public.social_posts;
drop policy if exists "social_posts write" on public.social_posts;
drop policy if exists "social_posts update" on public.social_posts;
drop policy if exists "social_posts delete" on public.social_posts;
create policy "social_posts read" on public.social_posts for select using (public.has_perm('taches'));
create policy "social_posts write" on public.social_posts for insert with check (public.has_perm('taches'));
create policy "social_posts update" on public.social_posts for update using (public.has_perm('taches')) with check (public.has_perm('taches'));
create policy "social_posts delete" on public.social_posts for delete using (public.has_perm('taches_equipe'));

insert into public.social_accounts (name, own, networks, note)
select 'AITECH Côte d''Ivoire', true, array['LinkedIn','Facebook','WhatsApp Business','TikTok'], 'Page de l''entreprise (plan d''action n°34 : 3 publications par semaine).'
where not exists (select 1 from public.social_accounts where own);
