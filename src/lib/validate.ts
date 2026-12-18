import { z } from 'zod'

/** Texte nettoyé (espaces retirés aux extrémités), borné. */
export const text = (max: number) => z.string().trim().max(max)
export const requiredText = (max: number, message = 'Champ obligatoire.') => z.string().trim().min(1, message).max(max)
export const email = z.string().trim().toLowerCase().max(254).regex(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, "L'adresse e-mail ne semble pas valide.")
/** Téléphone : chiffres, espaces, + - ( ) . ; 6 à 20 caractères. */
export const phone = z.string().trim().regex(/^[+\d][\d\s().-]{5,19}$/, 'Le numéro de téléphone ne semble pas valide.')
export const slug = z.string().trim().regex(/^[a-z0-9][a-z0-9-]{0,80}$/, 'Référence non valide.')
export const paymentReference = z.string().trim().toUpperCase().regex(/^(AIT|FOR|EVT)-[A-F0-9]{8}$/, 'Référence non reconnue.')

/** Panier : { slug: quantité } avec au plus 40 lignes, quantités entières de 1 à 20. */
export const cart = z.record(slug, z.coerce.number().int().min(1).max(20)).refine((c) => Object.keys(c).length > 0 && Object.keys(c).length <= 40, 'Panier vide ou trop volumineux.')

export const orderForm = z.object({ name: requiredText(120), email, phone })
export const cartQuoteForm = z.object({ name: requiredText(120), email, phone, company: text(160).optional(), note: text(1000).optional() })
export const quoteForm = z.object({ name: requiredText(120), email, message: requiredText(4000), phone: text(30).optional(), company: text(160).optional() })
export const enrollForm = z.object({ slug, name: requiredText(120), email, phone, company: text(160).optional(), message: text(1000).optional() })
export const eventForm = enrollForm.extend({ seats: z.coerce.number().int().min(1).max(10).default(1) })
export const lookupForm = z.object({ reference: paymentReference, email })

/** Premier message d'erreur lisible d'une validation, ou null si tout est valide. */
export function firstError(r: z.ZodSafeParseResult<unknown>): string | null {
  if (r.success) return null
  return r.error.issues[0]?.message ?? 'Données non valides.'
}

/** Lit un FormData en objet simple (valeurs texte uniquement). */
export function formObject(f: FormData): Record<string, string> {
  const o: Record<string, string> = {}
  for (const [k, v] of f.entries()) if (typeof v === 'string') o[k] = v
  return o
}
