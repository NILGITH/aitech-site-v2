import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { sessionClient } from './supabase'

/** Modules du backoffice soumis à autorisation. */
export const MODULES = [
  { key: 'devis', label: 'Demandes de devis' },
  { key: 'messagerie', label: 'Messagerie WhatsApp (lire et répondre)' },
  { key: 'boutique', label: 'Boutique (commandes et produits)' },
  { key: 'formations', label: 'Formations et inscriptions' },
  { key: 'evenements', label: 'Événements et participants' },
  { key: 'contenus', label: 'Contenus du site (pages, articles, équipe…)' },
  { key: 'parametres', label: 'Paramètres : paiements, notifications, clés' },
  { key: 'utilisateurs', label: 'Utilisateurs, profils et autorisations' },
  { key: 'compta', label: 'Comptabilité : factures, encaissements, comptes, dépenses' },
  { key: 'courriers', label: 'Courriers : rédiger (avec l’IA) et demander la validation' },
  { key: 'courriers_valider', label: 'Courriers : valider, signer et envoyer (DG)' },
  { key: 'recouvrement', label: 'Recouvrement : impayés et relances clients' },
  { key: 'rh', label: 'Ressources humaines : employés, congés, paie' },
  { key: 'infogerance', label: 'Infogérance : traiter les tickets qui me sont assignés, rapports' },
  { key: 'infogerance_admin', label: 'Infogérance : voir tous les tickets, assigner, gérer les clients et leurs liens' },
  { key: 'taches', label: 'Mon espace : mes tâches, rapport du soir, indicateurs' },
  { key: 'taches_equipe', label: "Pilotage de l'équipe : suivi des tâches, rapports, objectifs, plan d'action" },
] as const
export type Perm = (typeof MODULES)[number]['key']

/** Détail de ce que chaque autorisation permet (affiché dans Profils et autorisations et dans Mon profil). */
export const MODULE_INFO: Record<Perm, { group: string; can: string[]; risk?: string }> = {
  devis: { group: 'Clients et ventes', can: ['Voir et traiter les demandes de devis', 'Créer, envoyer, accepter ou refuser devis et proformas', 'Archiver ou supprimer un devis'] },
  messagerie: { group: 'Clients et ventes', can: ['Lire les conversations WhatsApp', 'Répondre aux clients depuis le backoffice'] },
  boutique: { group: 'Catalogue', can: ['Gérer les produits et leurs prix', 'Suivre et traiter les commandes'] },
  formations: { group: 'Catalogue', can: ['Gérer les formations et leurs modules', 'Voir et confirmer les inscriptions'] },
  evenements: { group: 'Catalogue', can: ['Gérer les événements', 'Voir les participants et valider les inscriptions'] },
  contenus: { group: 'Catalogue', can: ['Modifier les pages, articles, équipe et réalisations du site public'] },
  parametres: { group: 'Réglages', can: ['Régler les paiements, notifications et clés d’intégration', 'Activer les IA et les canaux e-mail et WhatsApp'], risk: 'Donne accès aux réglages sensibles du site.' },
  utilisateurs: { group: 'Réglages', can: ['Inviter, suspendre ou retirer des utilisateurs', 'Créer des profils et attribuer les autorisations', 'Renvoyer les liens d’accès'], risk: 'Permet de s’attribuer ou d’attribuer tous les droits : à réserver à la direction.' },
  compta: { group: 'Gestion', can: ['Créer et suivre les factures, encaissements et dépenses', 'Gérer les comptes et les abonnements', 'Rattacher factures et dépenses à un projet'], risk: 'Accès aux chiffres financiers de l’entreprise.' },
  courriers: { group: 'Clients et ventes', can: ['Rédiger des courriers, avec l’aide de l’IA', 'Choisir les membres en copie', 'Demander la validation du DG avant l’envoi'] },
  courriers_valider: { group: 'Clients et ventes', can: ['Valider ou refuser les courriers', 'Apposer la signature et le cachet', 'Envoyer le courrier au client en PDF'], risk: 'Engage l’entreprise : à réserver à la direction générale.' },
  recouvrement: { group: 'Gestion', can: ['Voir les impayés', 'Envoyer et suivre les relances clients'] },
  rh: { group: 'Gestion', can: ['Voir et modifier les fiches employés (contrat, salaire, contact d’urgence)', 'Générer et payer les bulletins', 'Gérer les congés et absences'], risk: 'Accès aux salaires et données personnelles des employés.' },
  infogerance: { group: 'Infogérance', can: ['Voir et traiter les tickets qui me sont assignés', 'Écrire les rapports d’intervention'] },
  infogerance_admin: { group: 'Infogérance', can: ['Voir tous les tickets et les assigner', 'Gérer les entreprises clientes, leurs contacts et leurs liens de connexion'] },
  taches: { group: 'Mon espace', can: ['Voir mes tâches du jour, importer des tâches', 'Écrire le rapport du soir', 'Utiliser l’Assistance IA et les projets'] },
  taches_equipe: { group: 'Pilotage', can: ['Voir les tâches et rapports de toute l’équipe', 'Fixer objectifs, KPI et plan d’action', 'Gérer les membres, leurs postes et les projets de développement'] },
}

export type Access = { user_id: string; email: string; full_name: string | null; role: string | null; permissions: string[]; active: boolean; poste?: string | null; postes?: string[]; phone?: string | null }

/** Profil de la personne connectée (une seule lecture par requête). */
export const getAccess = cache(async (): Promise<Access | null> => {
  const db = await sessionClient()
  if (!db) return null
  // Vérification locale de la signature du jeton (pas d'aller-retour vers Supabase) ; my_access revérifie côté base.
  const { data: c } = await db.auth.getClaims()
  if (!c?.claims) return null
  const { data } = await db.rpc('my_access')
  const a = data as Access | null
  return a && a.active ? a : null
})

export const can = (a: Access | null, p: Perm) => !!a && (a.permissions.includes('*') || a.permissions.includes(p))

/** À appeler en tête de chaque page protégée du backoffice. */
export async function requirePerm(p: Perm) {
  const a = await getAccess()
  if (!a) redirect('/admin/login')
  if (!can(a, p)) redirect(`/admin?refus=${p}`)
  return a
}

/** Module requis pour modifier une table de contenu. */
export function permForTable(table: string): Perm {
  if (table.startsWith('task_')) return 'taches_equipe'
  if (table === 'products') return 'boutique'
  if (table === 'trainings' || table === 'training_modules') return 'formations'
  if (table === 'events') return 'evenements'
  return 'contenus'
}

/** Page d'accueil de la personne après connexion : l'espace équipe si elle n'a que « Mon espace », sinon le backoffice. */
export const onlyTeamSpace = (a: Access) => !a.permissions.includes('*') && a.permissions.length > 0 && a.permissions.every((p) => p === 'taches' || p === 'courriers' || p === 'courriers_valider')
