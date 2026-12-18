import { redirect } from 'next/navigation'
import { sessionClient } from '@/lib/supabase'
import type { Perm } from '@/lib/access'

export const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim()

/** Vérifie la session et le droit demandé ; redirige vers la connexion sinon. */
export async function requireAdmin(perm?: Perm) {
  const db = await sessionClient()
  if (!db) redirect('/admin/login')
  const { data } = await db.auth.getUser()
  if (!data.user) redirect('/admin/login')
  const { data: ok } = await db.rpc(perm ? 'has_perm' : 'is_admin', perm ? { p: perm } : {})
  if (!ok) redirect(perm ? `/admin?refus=${perm}` : '/admin/login?refus=1')
  return db
}

