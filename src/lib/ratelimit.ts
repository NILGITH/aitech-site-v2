import { headers } from 'next/headers'

/**
 * Limitation de débit par adresse IP, en mémoire du serveur (fenêtre glissante).
 * Suffisant pour un serveur unique (VPS). Si le site tourne sur plusieurs instances, chaque instance compte séparément :
 * les limites par adresse e-mail de la base (limit_submissions, infra_otp) restent la protection de référence.
 */
const buckets = new Map<string, number[]>()
let lastSweep = 0

export function hit(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  const recent = (buckets.get(key) ?? []).filter((t) => now - t < windowMs)
  if (recent.length >= max) { buckets.set(key, recent); return false }
  recent.push(now)
  buckets.set(key, recent)
  if (now - lastSweep > 60_000) {
    lastSweep = now
    for (const [k, v] of buckets) if (v.every((t) => now - t >= windowMs * 4)) buckets.delete(k)
  }
  return true
}

export function resetRateLimits() { buckets.clear(); lastSweep = 0 }

/** Adresse IP du visiteur (derrière un proxy : première adresse de x-forwarded-for). */
export async function clientIp(): Promise<string> {
  const h = await headers()
  return (h.get('x-forwarded-for')?.split(',')[0] || h.get('x-real-ip') || 'inconnue').trim()
}

/** Vrai si la requête courante est autorisée pour cette action ; à utiliser en tête d'une action publique. */
export async function allow(action: string, max: number, windowMs: number): Promise<boolean> {
  return hit(`${action}:${await clientIp()}`, max, windowMs)
}

export const TOO_MANY = 'Trop de tentatives en peu de temps. Patientez quelques minutes puis réessayez.'
