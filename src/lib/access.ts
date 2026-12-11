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
  { key: 'recouvrement', label: 'Recouvrement : impayés et relances clients' },
  { key: 'rh', label: 'Ressources humaines : employés, congés, paie' },
  { key: 'infogerance', label: 'Infogérance : traiter les tickets qui me sont assignés, rapports' },
  { key: 'infogerance_admin', label: 'Infogérance : voir tous les tickets, assigner, gérer les clients et leurs liens' },
  { key: 'taches', label: 'Mon espace : mes tâches, rapport du soir, indicateurs' },
  { key: 'taches_equipe', label: "Pilotage de l'équipe : suivi des tâches, rapports, objectifs, plan d'action" },
] as const
export type Perm = (typeof MODULES)[number]['key']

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
export const onlyTeamSpace = (a: Access) => !a.permissions.includes('*') && a.permissions.length > 0 && a.permissions.every((p) => p === 'taches')
