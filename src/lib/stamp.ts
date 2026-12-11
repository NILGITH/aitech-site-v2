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
