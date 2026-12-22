import 'server-only'
import { createClient } from '@supabase/supabase-js'
import type { Access } from '@/lib/access'

/** Revérifie le mot de passe de la session auprès de Supabase, sans toucher à la session en cours. Renvoie un message d'erreur, ou null si le mot de passe est bon. */
export async function checkPassword(a: Access, password: string): Promise<string | null> {
  if (!password) return 'Saisissez votre mot de passe pour confirmer.'
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anon || !a.email) return 'Vérification impossible pour le moment.'
  const c = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } })
  const { error } = await c.auth.signInWithPassword({ email: a.email, password })
  return error ? 'Mot de passe incorrect : rien n’a été modifié.' : null
}
