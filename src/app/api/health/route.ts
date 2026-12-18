import { publicClient } from '@/lib/supabase'

export const dynamic = 'force-dynamic'

/** Contrôle de santé pour la supervision (VPS, répartiteur, outil d'alerte) : application + base de données. */
export async function GET() {
  const started = Date.now()
  const db = publicClient()
  if (!db) return Response.json({ ok: false, app: true, db: 'non configurée' }, { status: 503 })
  const { error } = await db.from('site_settings').select('key').limit(1)
  const ok = !error
  return Response.json({ ok, app: true, db: ok ? 'ok' : 'indisponible', ms: Date.now() - started }, { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } })
}
