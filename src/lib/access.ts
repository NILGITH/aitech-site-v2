import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { sessionClient } from './supabase'

export { CATALOG } from './perms'
import { CATALOG, hasPerm } from './perms'

/** Clé d'autorisation : module (« devis »), menu (« devis.documents ») ou action (« devis.documents.supprimer »). */
export type Perm = string

/** Modules (niveau supérieur du catalogue) : conservés pour « Mon profil ». */
export const MODULES = CATALOG.map((m) => ({ key: m.key, label: m.label }))
export const MODULE_INFO: Record<string, { group: string; can: string[]; risk?: string }> = Object.fromEntries(CATALOG.map((m) => [m.key, { group: m.group, can: m.can, risk: m.risk }]))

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

/** Droit module, menu ou action : accordé par la clé elle-même ou par un niveau supérieur ; pour un module ou un menu, aussi dès qu'une partie est accordée. */
export const can = (a: Access | null, p: Perm) => !!a && hasPerm(a.permissions, p)

/** À appeler en tête de chaque page protégée du backoffice. */
export async function requirePerm(p: Perm) {
  const a = await getAccess()
  if (!a) redirect('/admin/login')
  if (!can(a, p)) redirect(`/admin?refus=${p}`)
  return a
}

/** Autorisation requise pour lire (« voir ») ou modifier une table de contenu. */
export function permForTable(table: string, action: 'voir' | 'modifier' | 'supprimer' = 'voir'): Perm {
  if (table.startsWith('task_')) return 'taches_equipe.reglages'
  if (table === 'products') return `boutique.produits.${action}`
  if (table === 'trainings' || table === 'training_modules') return `formations.catalogue.${action}`
  if (table === 'events') return `evenements.catalogue.${action}`
  return `contenus.site.${action}`
}

/** Page d'accueil de la personne après connexion : l'espace équipe si elle n'a que « Mon espace », sinon le backoffice. */
export const onlyTeamSpace = (a: Access) => !a.permissions.includes('*') && a.permissions.length > 0 && a.permissions.every((p) => p === 'taches' || p === 'courriers' || p === 'courriers_valider')
