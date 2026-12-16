import 'server-only'
import { publicClient } from './supabase'

/** Adresse de l'image du cachet AITECH (Paramètres > Cachet), ou null. */
export async function getStamp(): Promise<string | null> {
  const db = publicClient()
  if (!db) return null
  const { data } = await db.from('doc_settings').select('value').eq('key', 'stamp').maybeSingle()
  const url = (data?.value as { url?: string } | null)?.url
  return url && /^https:\/\//.test(url) ? url : null
}

export type Signature = { url: string; name: string; title: string }
/** Signature du DG (Paramètres > Cachet), utilisée sur les courriers validés. */
export async function getSignature(): Promise<Signature> {
  const db = publicClient()
  const { data } = db ? await db.from('doc_settings').select('value').eq('key', 'signature').maybeSingle() : { data: null }
  const v = (data?.value ?? {}) as Partial<Signature>
  return { url: v.url && /^https:\/\//.test(v.url) ? v.url : '', name: v.name || 'Petronil DAGA', title: v.title || 'Directeur Général' }
}
