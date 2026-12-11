import { runTaskCron } from '@/lib/taskcron'

export const dynamic = 'force-dynamic'

/** Fin de journée (16 h 30, du lundi au vendredi) : rappelle le rapport du soir à ceux qui ne l'ont pas encore envoyé. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return new Response('Non autorisé', { status: 401 })
  return Response.json(await runTaskCron('rapport'))
}
