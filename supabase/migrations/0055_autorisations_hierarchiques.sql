-- Autorisations sur trois niveaux : module > menu > action (« devis », « devis.documents », « devis.documents.supprimer »).
-- Une clé couvre tout ce qui est en dessous ; pour un module ou un menu, la détention d'une partie suffit à y accéder (le détail est vérifié par l'application).
create or replace function public.has_perm(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from unnest(public._eff_perms(auth.uid())) h
    where h = '*' or h = p or starts_with(p, h || '.') or starts_with(h, p || '.')
  );
$$;

-- Réorganisation des profils selon les postes : chacun reçoit uniquement ce qui sert son métier.
update public.roles set description = 'Facturation, encaissements, dépenses, recouvrement, paie et congés ; édite devis et proformas.', permissions = array['taches','courriers','compta','recouvrement','rh.employes.voir','rh.paie','rh.conges','devis.documents.voir','devis.documents.creer','devis.documents.modifier','devis.documents.envoyer','boutique.commandes'] where poste = 'admin';
update public.roles set description = 'Traite les demandes de devis, les commandes et les inscriptions ; réponses WhatsApp.', permissions = array['taches','courriers','messagerie','devis.demandes.voir','devis.demandes.traiter','devis.documents.voir','devis.documents.creer','devis.documents.modifier','devis.documents.envoyer','boutique.commandes','formations.inscriptions','evenements.participants.voir'] where poste = 'commercial';
update public.roles set description = 'Pilote la vente et le marketing : devis, messagerie, commandes, formations, événements et contenus du site.', permissions = array['taches','courriers','devis','messagerie','boutique.commandes','formations','evenements','contenus'] where poste = 'resp_com';
update public.roles set description = 'Réseaux sociaux et contenus : espace personnel, contenus du site, événements, messagerie.', permissions = array['taches','contenus.site.voir','contenus.site.modifier','evenements.catalogue','evenements.participants.voir','messagerie'] where poste = 'community';
update public.roles set description = 'Offre cybersécurité : tickets d’infogérance, demandes de devis et édition des devis.', permissions = array['taches','courriers','infogerance','devis.demandes.voir','devis.demandes.traiter','devis.documents.voir','devis.documents.creer','devis.documents.modifier'] where poste = 'cyber';
update public.roles set description = 'Espace personnel : tâches du jour, rapport du soir, indicateurs.', permissions = array['taches'] where poste in ('dev_mobile','dev_web');
update public.roles set description = 'Exploitation : tickets d’infogérance, clés d’intégration, notifications et IA.', permissions = array['taches','infogerance','parametres.cles','parametres.assistant','parametres.notifications'] where poste = 'devops';
update public.roles set description = 'Interventions réseau et maintenance : tickets, demandes de devis, édition des devis matériel.', permissions = array['taches','courriers','infogerance','devis.demandes.voir','devis.documents.voir','devis.documents.creer','devis.documents.modifier'] where poste = 'technicien';
update public.roles set description = 'Pilote l''équipe et accès complet au backoffice.', permissions = array['*'] where poste = 'dg';
update public.roles set description = 'Met à jour les textes, images, articles et pages du site.', permissions = array['taches','contenus'] where name = 'Éditeur de contenus' and poste is null;
update public.roles set description = 'Gère les demandes, la boutique, les formations, les événements, les contenus et le recouvrement (sans RH, comptabilité ni réglages).', permissions = array['taches','courriers','devis','messagerie','boutique','formations','evenements','contenus','recouvrement'] where name = 'Gestionnaire' and poste is null;
