/**
 * Adresse publique du site. À renseigner avec NEXT_PUBLIC_SITE_URL (domaine définitif de chaque environnement).
 * Sans cette variable : adresse Vercel du déploiement si elle existe, sinon localhost (développement).
 */
function resolveSiteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL
  if (explicit) return explicit
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL
  if (vercel) return `https://${vercel}`
  return 'http://localhost:3000'
}
export const SITE_URL = resolveSiteUrl().replace(/\/$/, '')

/**
 * Adresse dédiée à l'administration et à l'espace équipe (NEXT_PUBLIC_ADMIN_URL, ex. https://admin.votre-domaine.ci).
 * Sans cette variable, tout reste sur l'adresse publique du site.
 */
export const ADMIN_URL = (process.env.NEXT_PUBLIC_ADMIN_URL || SITE_URL).replace(/\/$/, '')
