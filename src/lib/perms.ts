/**
 * Catalogue des autorisations, sur trois niveaux : module > menu > action.
 * Clés : « devis » (tout le module), « devis.documents » (tout le menu), « devis.documents.supprimer » (une seule action).
 * Un niveau supérieur couvre tout ce qui est dessous ; « * » couvre tout.
 * Utilisable côté serveur et côté navigateur.
 */
export type Action = { key: string; label: string; risk?: string }
export type Menu = { key: string; label: string; can: string; actions: Action[] }
export type Module = { key: string; label: string; group: string; can: string[]; risk?: string; menus: Menu[] }

const A = (key: string, label: string, risk?: string): Action => ({ key, label, risk })

export const CATALOG: Module[] = [
  { key: 'tableau', label: 'Tableau de bord principal', group: 'Général', can: ['Voir le tableau de bord de l’accueil : devis, commandes, inscriptions, événements, sondage'], menus: [
    { key: 'principal', label: 'Tableau de bord', can: 'Chiffres clés et activité récente', actions: [] },
  ] },
  { key: 'devis', label: 'Devis et proformas', group: 'Clients et ventes', can: ['Traiter les demandes de devis', 'Créer, envoyer, accepter ou refuser devis et proformas'], menus: [
    { key: 'demandes', label: 'Demandes de devis', can: 'Demandes reçues du site', actions: [A('voir', 'Voir les demandes'), A('traiter', 'Traiter (statut, créer un devis)'), A('supprimer', 'Supprimer une demande', 'Suppression définitive')] },
    { key: 'documents', label: 'Devis et proformas', can: 'Documents envoyés aux clients', actions: [A('voir', 'Voir et télécharger'), A('creer', 'Créer'), A('modifier', 'Modifier (lignes, remises, conditions)'), A('envoyer', 'Envoyer au client (avec copies)', 'Engage l’entreprise'), A('supprimer', 'Supprimer ou annuler', 'Suppression définitive')] },
  ] },
  { key: 'commercial', label: 'CRM', group: 'Clients et ventes', can: ['Pistes et suivi jusqu’au devis', 'E-mails de prospection', 'Prospection réseaux sociaux', 'Veille concurrentielle'], menus: [
    { key: 'pipeline', label: 'Pipeline des pistes', can: 'Appels d’offres, entreprises, événements, recrutements', actions: [A('voir', 'Voir les pistes'), A('modifier', 'Créer, modifier, changer le statut, convertir en tâche'), A('supprimer', 'Supprimer une piste', 'Suppression définitive')] },
    { key: 'prospection', label: 'Prospection réseaux sociaux', can: 'Startups et organisateurs à contacter', actions: [A('voir', 'Voir'), A('modifier', 'Créer et modifier')] },
    { key: 'mails', label: 'E-mails de prospection', can: 'Brouillons préparés et envois', actions: [A('voir', 'Voir les brouillons et les envois'), A('modifier', 'Rédiger, modifier, supprimer un brouillon'), A('envoyer', 'Envoyer au prospect (avec copies)', 'Engage l’entreprise')] },
    { key: 'veille', label: 'Veille concurrentielle', can: 'Concurrents d’AITECH et signaux du marché', actions: [A('voir', 'Voir'), A('modifier', 'Créer et modifier')] },
  ] },
  { key: 'messagerie', label: 'Messagerie WhatsApp', group: 'Clients et ventes', can: ['Lire les conversations WhatsApp', 'Répondre aux clients'], menus: [
    { key: 'whatsapp', label: 'Conversations', can: 'Boîte WhatsApp', actions: [A('voir', 'Lire les conversations'), A('repondre', 'Répondre aux clients')] },
  ] },
  { key: 'courriers', label: 'Courriers : rédiger', group: 'Clients et ventes', can: ['Rédiger des courriers avec l’IA', 'Demander la validation du DG'], menus: [] },
  { key: 'courriers_valider', label: 'Courriers : valider, signer, envoyer (DG)', group: 'Clients et ventes', can: ['Valider ou refuser', 'Apposer signature et cachet', 'Envoyer le courrier au client'], risk: 'Engage l’entreprise : à réserver à la direction générale.', menus: [] },
  { key: 'communication', label: 'Communication', group: 'Communication', can: ['Pages et réseaux de chaque entreprise', 'Publications et calendrier éditorial (import d’un fichier)'], menus: [
    { key: 'tableau', label: 'Tableau de bord', can: 'Avancement des publications par entreprise', actions: [] },
    { key: 'publications', label: 'Publications', can: 'Planning, statuts, liens et résultats', actions: [A('modifier', 'Créer et modifier'), A('supprimer', 'Supprimer', 'Suppression définitive')] },
    { key: 'calendrier', label: 'Calendrier éditorial', can: 'Importer un calendrier et générer le planning', actions: [A('importer', 'Importer un calendrier'), A('supprimer', 'Supprimer un import', 'Supprime toutes ses publications')] },
    { key: 'entreprises', label: 'Entreprises et réseaux', can: 'Pages suivies et leurs réseaux', actions: [A('modifier', 'Créer et modifier')] },
  ] },
  { key: 'boutique', label: 'Boutique', group: 'Catalogue', can: ['Commandes et produits'], menus: [
    { key: 'commandes', label: 'Commandes', can: 'Suivi des commandes', actions: [A('voir', 'Voir les commandes'), A('traiter', 'Changer le statut')] },
    { key: 'produits', label: 'Produits', can: 'Catalogue produits et prix', actions: [A('voir', 'Voir'), A('modifier', 'Créer et modifier'), A('supprimer', 'Supprimer', 'Suppression définitive')] },
  ] },
  { key: 'formations', label: 'Formations', group: 'Catalogue', can: ['Formations et inscriptions'], menus: [
    { key: 'inscriptions', label: 'Inscriptions', can: 'Inscrits aux formations', actions: [A('voir', 'Voir les inscriptions'), A('confirmer', 'Confirmer ou refuser')] },
    { key: 'catalogue', label: 'Formations et modules', can: 'Catalogue des formations', actions: [A('voir', 'Voir'), A('modifier', 'Créer et modifier'), A('supprimer', 'Supprimer', 'Suppression définitive')] },
  ] },
  { key: 'evenements', label: 'Événements', group: 'Catalogue', can: ['Événements et participants'], menus: [
    { key: 'participants', label: 'Participants', can: 'Inscrits aux événements', actions: [A('voir', 'Voir les participants'), A('valider', 'Valider les inscriptions')] },
    { key: 'catalogue', label: 'Événements', can: 'Catalogue des événements', actions: [A('voir', 'Voir'), A('modifier', 'Créer et modifier'), A('supprimer', 'Supprimer', 'Suppression définitive')] },
  ] },
  { key: 'contenus', label: 'Site web public', group: 'Catalogue', can: ['Pages, articles, équipe, réalisations'], menus: [
    { key: 'site', label: 'Contenus du site', can: 'Diaporama, services, solutions, réalisations, équipe, articles, FAQ', actions: [A('voir', 'Voir'), A('modifier', 'Créer et modifier'), A('supprimer', 'Supprimer', 'Suppression définitive')] },
  ] },
  { key: 'compta', label: 'Comptabilité', group: 'Gestion', can: ['Factures, encaissements, dépenses, comptes, abonnements'], risk: 'Accès aux chiffres financiers de l’entreprise.', menus: [
    { key: 'compta', label: 'Comptabilité', can: 'Factures, encaissements, dépenses, comptes', actions: [A('voir', 'Voir les chiffres'), A('ecrire', 'Créer et modifier (factures, encaissements, dépenses)'), A('supprimer', 'Supprimer ou annuler', 'Suppression définitive')] },
    { key: 'abonnements', label: 'Abonnements', can: 'Abonnements clients et fournisseurs', actions: [A('voir', 'Voir'), A('ecrire', 'Créer et modifier'), A('supprimer', 'Supprimer', 'Suppression définitive')] },
  ] },
  { key: 'recouvrement', label: 'Recouvrement', group: 'Gestion', can: ['Impayés et relances'], menus: [
    { key: 'impayes', label: 'Impayés et relances', can: 'Suivi des impayés', actions: [A('voir', 'Voir les impayés'), A('relancer', 'Envoyer une relance'), A('supprimer', 'Supprimer une relance', 'Suppression définitive')] },
  ] },
  { key: 'rh', label: 'Ressources humaines', group: 'Gestion', can: ['Employés, paie, congés'], risk: 'Accès aux salaires et aux données personnelles.', menus: [
    { key: 'employes', label: 'Employés', can: 'Fiches employés', actions: [A('voir', 'Voir les fiches'), A('modifier', 'Créer et modifier', 'Contrat et salaire'), A('supprimer', 'Supprimer', 'Suppression définitive')] },
    { key: 'paie', label: 'Paie', can: 'Bulletins de paie', actions: [A('generer', 'Générer et modifier les bulletins', 'Salaires'), A('payer', 'Marquer comme payé', 'Écriture comptable'), A('supprimer', 'Supprimer', 'Suppression définitive')] },
    { key: 'conges', label: 'Congés et absences', can: 'Demandes de congés', actions: [A('saisir', 'Saisir une absence'), A('decider', 'Accepter ou refuser'), A('supprimer', 'Supprimer', 'Suppression définitive')] },
  ] },
  { key: 'infogerance', label: 'Infogérance : mes tickets', group: 'Infogérance', can: ['Traiter les tickets assignés', 'Rapports d’intervention'], menus: [] },
  { key: 'infogerance_admin', label: 'Infogérance : administration', group: 'Infogérance', can: ['Voir tous les tickets et les assigner', 'Clients, liens d’accès, options'], menus: [] },
  { key: 'taches', label: 'Mon espace', group: 'Mon travail', can: ['Mes tâches, rapport du soir, indicateurs', 'Assistance IA et projets'], menus: [] },
  { key: 'taches_equipe', label: 'Pilotage de l’équipe', group: 'Pilotage', can: ['Tâches et rapports de toute l’équipe'], menus: [
    { key: 'suivi', label: 'Suivi de l’équipe', can: 'Tâches et rapports de chacun', actions: [] },
    { key: 'objectifs', label: 'Objectifs et KPI', can: 'Objectifs de l’équipe', actions: [] },
    { key: 'plan', label: 'Plan d’action', can: 'Phases et priorités', actions: [] },
    { key: 'membres', label: 'Équipe et postes', can: 'Membres, postes, invitations', actions: [] },
    { key: 'reglages', label: 'Réglages des tâches', can: 'Modèles de tâches, indicateurs, rituels', actions: [] },
  ] },
  { key: 'parametres', label: 'Paramètres techniques', group: 'Réglages', can: ['Paiements, notifications, clés'], risk: 'Réglages sensibles du site.', menus: [
    { key: 'paiements', label: 'Paiement en ligne', can: 'Clés et moyens de paiement', actions: [] },
    { key: 'echeances', label: 'Paiement en plusieurs fois', can: 'Échéances', actions: [] },
    { key: 'calendrier', label: 'Calendrier de travail', can: 'Jours et horaires de travail, jours fériés, demi-journées', actions: [] },
    { key: 'notifications', label: 'Notifications', can: 'E-mail et WhatsApp', actions: [] },
    { key: 'cachet', label: 'Cachet et signature', can: 'Cachet des documents, signature du DG', actions: [] },
    { key: 'assistant', label: 'Assistance IA (clés)', can: 'Clés des IA', actions: [] },
    { key: 'cles', label: 'Clés et sécurité', can: 'Clés d’intégration', actions: [] },
  ] },
  { key: 'utilisateurs', label: 'Utilisateurs et autorisations', group: 'Réglages', can: ['Inviter, suspendre, attribuer les droits'], risk: 'Permet de s’attribuer tous les droits : à réserver à la direction.', menus: [
    { key: 'personnes', label: 'Utilisateurs', can: 'Inviter, suspendre, retirer', actions: [] },
    { key: 'profils', label: 'Profils et autorisations', can: 'Créer les profils et régler leurs droits', actions: [] },
  ] },
]

/** Feuilles du catalogue : l'action si le menu en a, sinon le menu, sinon le module. */
export function leaves(m: Module): string[] {
  if (!m.menus.length) return [m.key]
  return m.menus.flatMap((mn) => (mn.actions.length ? mn.actions.map((a) => `${m.key}.${mn.key}.${a.key}`) : [`${m.key}.${mn.key}`]))
}
export const ALL_LEAVES = CATALOG.flatMap(leaves)

/** Une autorisation couvre-t-elle la clé demandée ? (« * », la clé elle-même ou un niveau supérieur) */
export const covers = (held: string, want: string) => held === '*' || held === want || want.startsWith(`${held}.`)

/** Droit précis (action ou menu) : accordé si la personne détient cette clé ou un niveau supérieur. */
export function hasPerm(perms: readonly string[] | null | undefined, want: string): boolean {
  const p = perms ?? []
  if (p.some((h) => covers(h, want))) return true
  // Clé de module ou de menu : accordée aussi dès qu'une partie est autorisée (accès à l'écran, le détail se règle plus bas).
  return p.some((h) => h.startsWith(`${want}.`))
}

/** Développe des autorisations stockées (modules, menus, actions) en feuilles. */
export function expand(perms: readonly string[]): Set<string> {
  const out = new Set<string>()
  if (perms.includes('*')) { ALL_LEAVES.forEach((l) => out.add(l)); return out }
  for (const l of ALL_LEAVES) if (perms.some((h) => covers(h, l))) out.add(l)
  return out
}

/** Regroupe des feuilles en clés les plus courtes possibles (module entier, menu entier, sinon actions). */
export function compress(sel: ReadonlySet<string>): string[] {
  const out: string[] = []
  for (const m of CATALOG) {
    const ls = leaves(m)
    if (ls.every((l) => sel.has(l))) { out.push(m.key); continue }
    for (const mn of m.menus) {
      const base = `${m.key}.${mn.key}`
      const ml = mn.actions.length ? mn.actions.map((a) => `${base}.${a.key}`) : [base]
      if (ml.every((l) => sel.has(l))) out.push(base)
      else ml.filter((l) => sel.has(l)).forEach((l) => out.push(l))
    }
  }
  return out
}

/** Libellé lisible d'une clé. */
export function labelOf(key: string): string {
  if (key === '*') return 'Accès complet'
  const [mk, nk, ak] = key.split('.')
  const m = CATALOG.find((x) => x.key === mk)
  if (!m) return key
  if (!nk) return m.label
  const mn = m.menus.find((x) => x.key === nk)
  if (!mn) return key
  if (!ak) return `${m.label} › ${mn.label}`
  return `${m.label} › ${mn.label} › ${mn.actions.find((a) => a.key === ak)?.label ?? ak}`
}
