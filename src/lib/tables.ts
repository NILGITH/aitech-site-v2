export type Field = { name: string; label: string; type: 'text' | 'textarea' | 'number' | 'bool' | 'list' | 'select' | 'json' | 'image' | 'ref' | 'datetime' | 'date'; required?: boolean; options?: string[]; ref?: { table: string; label: string } }
export type TableDef = { label: string; key: string; order: string; title: string; fields: Field[] }

const pos: Field = { name: 'position', label: 'Ordre', type: 'number' }
const pub: Field = { name: 'published', label: 'Publié', type: 'bool' }

/** Tables modifiables depuis le backoffice (Contenus et Boutique). */
export const TABLES: Record<string, TableDef> = {
  slides: { label: "Diaporama de l'accueil", key: 'id', order: 'position', title: 'title', fields: [
    { name: 'tab_label', label: "Nom de l'onglet", type: 'text', required: true },
    { name: 'title', label: 'Titre', type: 'text', required: true },
    { name: 'body', label: 'Texte', type: 'textarea', required: true },
    { name: 'image_url', label: 'Image', type: 'image' }, pos, pub] },
  services: { label: 'Services', key: 'id', order: 'position', title: 'title', fields: [
    { name: 'title', label: 'Titre', type: 'text', required: true },
    { name: 'slug', label: 'Identifiant (sans espace)', type: 'text', required: true },
    { name: 'pole', label: 'Pôle', type: 'select', options: ['connecter', 'innover', 'transformer'], required: true },
    { name: 'summary', label: 'Description', type: 'textarea', required: true },
    { name: 'features', label: 'Prestations (une par ligne)', type: 'list' }, pos, pub] },
  solutions: { label: 'Solutions', key: 'id', order: 'position', title: 'title', fields: [
    { name: 'title', label: 'Titre', type: 'text', required: true },
    { name: 'slug', label: 'Identifiant (sans espace)', type: 'text', required: true },
    { name: 'summary', label: 'Description', type: 'textarea', required: true },
    { name: 'tags', label: 'Atouts (un par ligne)', type: 'list' }, pos, pub] },
  projects: { label: 'Réalisations', key: 'id', order: 'position', title: 'title', fields: [
    { name: 'title', label: 'Titre', type: 'text', required: true },
    { name: 'slug', label: 'Identifiant (sans espace)', type: 'text', required: true },
    { name: 'client', label: 'Client', type: 'text', required: true },
    { name: 'category', label: 'Catégorie', type: 'select', options: ['infra', 'web', 'mobile'], required: true },
    { name: 'tag', label: 'Étiquette affichée', type: 'text', required: true },
    { name: 'summary', label: 'Description', type: 'textarea', required: true },
    { name: 'image_url', label: 'Image', type: 'image' }, pos, pub] },
  team_members: { label: 'Équipe', key: 'id', order: 'position', title: 'name', fields: [
    { name: 'name', label: 'Nom', type: 'text', required: true },
    { name: 'role', label: 'Fonction', type: 'text', required: true },
    { name: 'bio', label: 'Biographie', type: 'textarea' },
    { name: 'photo_url', label: 'Photo', type: 'image' }, pos, pub] },
  posts: { label: 'Articles du blog', key: 'id', order: 'published_at', title: 'title', fields: [
    { name: 'title', label: 'Titre', type: 'text', required: true },
    { name: 'slug', label: 'Identifiant (sans espace)', type: 'text', required: true },
    { name: 'category', label: 'Catégorie', type: 'text', required: true },
    { name: 'author', label: 'Auteur', type: 'text' },
    { name: 'excerpt', label: 'Résumé', type: 'textarea', required: true },
    { name: 'body', label: "Texte de l'article", type: 'textarea' },
    { name: 'cover_url', label: 'Image de couverture', type: 'image' },
    { name: 'published_at', label: 'Date de publication (AAAA-MM-JJ)', type: 'text' }, pub] },
  trainings: { label: 'Formations', key: 'id', order: 'position', title: 'title', fields: [
    { name: 'title', label: 'Titre', type: 'text', required: true },
    { name: 'slug', label: 'Identifiant (sans espace)', type: 'text', required: true },
    { name: 'type', label: 'Type', type: 'select', options: ['Présentiel', 'En ligne', 'Hybride'], required: true },
    { name: 'level', label: 'Niveau', type: 'select', options: ['Débutant', 'Intermédiaire', 'Avancé'], required: true },
    { name: 'summary', label: 'Résumé', type: 'textarea', required: true },
    { name: 'description', label: 'Présentation détaillée', type: 'textarea' },
    { name: 'duration', label: 'Durée (ex. 5 jours)', type: 'text' },
    { name: 'price_xof', label: 'Prix (FCFA)', type: 'number', required: true },
    { name: 'next_session', label: 'Prochaine session (texte affiché)', type: 'text' },
    { name: 'starts_on', label: 'Date de début (sert au calendrier des versements)', type: 'date' },
    { name: 'installments_allowed', label: 'Paiement en plusieurs fois autorisé', type: 'bool' },
    { name: 'image_url', label: 'Image', type: 'image' }, pos, pub] },
  training_modules: { label: 'Modules de formation', key: 'id', order: 'position', title: 'title', fields: [
    { name: 'training_id', label: 'Formation', type: 'ref', ref: { table: 'trainings', label: 'title' }, required: true },
    { name: 'title', label: 'Titre du module', type: 'text', required: true },
    { name: 'content', label: 'Contenu', type: 'textarea' },
    { name: 'duration', label: 'Durée', type: 'text' }, pos, pub] },
  events: { label: 'Événements', key: 'id', order: 'starts_at', title: 'title', fields: [
    { name: 'title', label: 'Titre', type: 'text', required: true },
    { name: 'slug', label: 'Identifiant (sans espace)', type: 'text', required: true },
    { name: 'category', label: 'Catégorie', type: 'select', options: ['Conférence', 'Atelier', 'Webinaire', 'Salon', 'Lancement', 'Autre'], required: true },
    { name: 'format', label: 'Format', type: 'select', options: ['Présentiel', 'En ligne', 'Hybride'], required: true },
    { name: 'starts_at', label: 'Début (heure d’Abidjan)', type: 'datetime', required: true },
    { name: 'ends_at', label: 'Fin (heure d’Abidjan)', type: 'datetime' },
    { name: 'location', label: 'Lieu ou lien', type: 'text' },
    { name: 'summary', label: 'Résumé', type: 'textarea', required: true },
    { name: 'description', label: 'Programme détaillé', type: 'textarea' },
    { name: 'price_xof', label: 'Prix par place (FCFA, 0 = gratuit)', type: 'number', required: true },
    { name: 'capacity', label: 'Nombre de places (vide = illimité)', type: 'number' },
    { name: 'registration_open', label: 'Inscriptions ouvertes', type: 'bool' },
    { name: 'installments_allowed', label: 'Paiement en plusieurs fois autorisé', type: 'bool' },
    { name: 'image_url', label: 'Image', type: 'image' }, pub] },
  faqs: { label: 'Chatbot : questions fréquentes', key: 'id', order: 'position', title: 'question', fields: [
    { name: 'question', label: 'Question', type: 'text', required: true },
    { name: 'answer', label: 'Réponse ({phones}, {email}, {address}, {hours} sont remplacés)', type: 'textarea', required: true },
    { name: 'keywords', label: 'Mots-clés déclencheurs (un par ligne, sans accent)', type: 'list' }, pos, pub] },
  products: { label: 'Produits de la boutique', key: 'id', order: 'position', title: 'name', fields: [
    { name: 'name', label: 'Nom', type: 'text', required: true },
    { name: 'slug', label: 'Identifiant (sans espace)', type: 'text', required: true },
    { name: 'category', label: 'Catégorie', type: 'text', required: true },
    { name: 'description', label: 'Description', type: 'textarea', required: true },
    { name: 'price_xof', label: 'Prix (FCFA)', type: 'number', required: true },
    { name: 'image_url', label: 'Image', type: 'image' },
    { name: 'installments_allowed', label: 'Paiement en plusieurs fois autorisé', type: 'bool' }, pos,
    { name: 'active', label: 'En vente', type: 'bool' }] },
  site_settings: { label: 'Coordonnées', key: 'key', order: 'key', title: 'key', fields: [
    { name: 'key', label: 'Clé (contact)', type: 'text', required: true },
    { name: 'value', label: 'Valeur (JSON : phones, whatsapp, email, address, hours)', type: 'json', required: true }] },

  // --- Tâches de l'équipe (réservé au module « taches_equipe »)
  task_templates: { label: 'Modèles de tâches par poste', key: 'id', order: 'position', title: 'title', fields: [
    { name: 'poste', label: 'Poste', type: 'select', options: ['dg', 'technicien', 'devops', 'dev_web', 'dev_mobile', 'commercial'], required: true },
    { name: 'freq', label: 'Fréquence', type: 'select', options: ['quotidien', 'semaine', 'mensuel'], required: true },
    { name: 'title', label: 'Tâche', type: 'text', required: true },
    { name: 'time_slot', label: 'Horaire ou jour affiché', type: 'text' },
    { name: 'days', label: 'Jours de la semaine (1 = lundi … 6 = samedi, séparés par des virgules) — fréquence « semaine »', type: 'text' },
    { name: 'month_rule', label: 'Règle du mois : jour:5 · debut · fin · mois — fréquence « mensuel »', type: 'text' },
    { name: 'detail', label: 'Comment faire', type: 'textarea' },
    { name: 'deliverable', label: 'Livrable ou preuve', type: 'text' },
    { name: 'indicator', label: 'Indicateur', type: 'text' },
    { name: 'tool', label: 'Outil', type: 'text' },
    { name: 'optional', label: 'Facultatif (ne compte pas dans l’avancement)', type: 'bool' },
    { name: 'active', label: 'Active', type: 'bool' }, pos] },
  task_metrics: { label: 'Chiffres du rapport du soir (objectifs par phase)', key: 'id', order: 'position', title: 'label', fields: [
    { name: 'poste', label: 'Poste', type: 'select', options: ['dg', 'technicien', 'devops', 'dev_web', 'dev_mobile', 'commercial'], required: true },
    { name: 'label', label: 'Indicateur du jour', type: 'text', required: true },
    { name: 't1', label: 'Objectif par jour — phase 1 (J1 à J30)', type: 'number', required: true },
    { name: 't2', label: 'Objectif par jour — phase 2 (J31 à J90)', type: 'number', required: true },
    { name: 't3', label: 'Objectif par jour — phase 3 et suite (J91 et plus)', type: 'number', required: true },
    { name: 'proof', label: 'Où vérifier', type: 'text' }, pos] },
  task_phase_priorities: { label: 'Priorités par phase et par poste', key: 'id', order: 'position', title: 'priority', fields: [
    { name: 'poste', label: 'Poste', type: 'select', options: ['dg', 'technicien', 'devops', 'dev_web', 'dev_mobile', 'commercial'], required: true },
    { name: 'phase', label: 'Phase (1, 2 ou 3)', type: 'number', required: true },
    { name: 'label', label: 'Libellé de la phase', type: 'text' },
    { name: 'priority', label: 'Priorité du moment', type: 'text', required: true },
    { name: 'tasks', label: 'Tâches spécifiques à ajouter', type: 'textarea' },
    { name: 'expected', label: 'Résultat attendu en fin de phase', type: 'textarea' }, pos] },
  task_indicators: { label: 'Indicateurs personnels suivis', key: 'id', order: 'position', title: 'label', fields: [
    { name: 'poste', label: 'Poste', type: 'select', options: ['dg', 'technicien', 'devops', 'dev_web', 'dev_mobile', 'commercial'], required: true },
    { name: 'freq', label: 'Fréquence', type: 'select', options: ['Quotidien', 'Hebdomadaire', 'Mensuel'], required: true },
    { name: 'label', label: 'Indicateur', type: 'text', required: true },
    { name: 'target', label: 'Cible', type: 'text' }, pos] },
  task_rituals: { label: "Rituels de l'équipe", key: 'id', order: 'position', title: 'title', fields: [
    { name: 'title', label: 'Rituel', type: 'text', required: true },
    { name: 'when_text', label: 'Quand', type: 'text' },
    { name: 'days', label: 'Jours de la semaine concernés (1 = lundi … 5 = vendredi, séparés par des virgules)', type: 'text' },
    { name: 'who', label: 'Qui', type: 'text' },
    { name: 'agenda', label: 'Ordre du jour', type: 'textarea' },
    { name: 'result', label: 'Résultat attendu', type: 'text' }, pos] },
  task_phases: { label: 'Phases de la relance (dates)', key: 'phase', order: 'phase', title: 'label', fields: [
    { name: 'phase', label: 'Numéro', type: 'number', required: true },
    { name: 'label', label: 'Libellé', type: 'text', required: true },
    { name: 'starts', label: 'Début', type: 'date', required: true },
    { name: 'ends', label: 'Fin', type: 'date', required: true }] },
  infra_options: { label: 'Assistance : options', key: 'id', order: 'position', title: 'label', fields: [
    { name: 'kind', label: 'Type de demande', type: 'select', options: ['assistance', 'maintenance', 'incident', 'information', 'videosurveillance'], required: true },
    { name: 'label', label: 'Option affichée au client', type: 'text', required: true },
    { name: 'description', label: 'Courte description', type: 'text' },
    { name: 'hint', label: 'Aide à la saisie (affichée dans la description)', type: 'text' },
    { name: 'position', label: 'Ordre', type: 'number' },
    { name: 'active', label: 'Actif', type: 'bool' }] },
  infra_suboptions: { label: 'Assistance : sous-options', key: 'id', order: 'position', title: 'label', fields: [
    { name: 'option_id', label: 'Option parente', type: 'ref', required: true, ref: { table: 'infra_options', label: 'label' } },
    { name: 'label', label: 'Sous-option affichée au client', type: 'text', required: true },
    { name: 'description', label: 'Courte description', type: 'text' },
    { name: 'hint', label: 'Aide à la saisie (affichée dans la description)', type: 'text' },
    { name: 'priority', label: 'Urgence proposée', type: 'select', options: ['basse', 'normale', 'haute', 'urgente'], required: true },
    { name: 'position', label: 'Ordre', type: 'number' },
    { name: 'active', label: 'Actif', type: 'bool' }] },
}
