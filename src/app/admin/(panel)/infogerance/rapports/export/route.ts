import { getAccess, can } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { KINDS, PRIORITIES, stLabel, getKinds } from '@/lib/infra'
import { TICKET_COLS, type AdminTicket, type Tech } from '@/lib/infra-admin'

export const dynamic = 'force-dynamic'

const cell = (v: unknown) => {
  let s = String(v ?? '').replace(/\r?\n/g, ' ')
  if (/^[=+\-@]/.test(s)) s = `'${s}` // évite l'exécution de formules à l'ouverture dans Excel
  return `"${s.replace(/"/g, '""')}"`
}

export async function GET(req: Request) {
  await getKinds()
  const a = await getAccess()
  if (!a || !(can(a, 'infogerance') || can(a, 'infogerance_admin'))) return new Response('Non autorisé', { status: 401 })
  const u = new URL(req.url)
  const du = /^\d{4}-\d{2}-\d{2}$/.test(u.searchParams.get('du') ?? '') ? u.searchParams.get('du')! : '2000-01-01'
  const au = /^\d{4}-\d{2}-\d{2}$/.test(u.searchParams.get('au') ?? '') ? u.searchParams.get('au')! : '2100-01-01'
  const client = u.searchParams.get('client'), tech = u.searchParams.get('tech')
  const db = (await sessionClient())!
  let q = db.from('infra_tickets').select(`${TICKET_COLS}, infra_clients(name)`).gte('created_at', `${du}T00:00:00+00:00`).lte('created_at', `${au}T23:59:59+00:00`).order('created_at').limit(5000)
  if (client) q = client === 'part' ? q.is('client_id', null) : q.eq('client_id', client)
  if (tech) q = q.eq('assigned_to', tech)
  const [{ data }, { data: techs }] = await Promise.all([q, db.rpc('infra_techs')])
  const tn = new Map(((techs ?? []) as Tech[]).map((t) => [t.user_id, t.full_name]))
  const rows = (data ?? []) as unknown as (AdminTicket & { infra_clients: { name: string } | null })[]
  const head = ['Numéro', 'Reçu le', 'Client', 'Demandeur', 'Type', 'Priorité', 'Sujet', 'Statut', 'Technicien', '1re réponse', 'Résolu le', 'Clôturé le', 'Solution']
  const lines = rows.map((r) => [r.number, r.created_at, r.infra_clients?.name ?? 'Particulier', r.requester_name, KINDS[r.kind], PRIORITIES[r.priority], r.subject, stLabel(r), r.assigned_to ? tn.get(r.assigned_to) ?? '' : '', r.first_response_at ?? '', r.resolved_at ?? '', r.closed_at ?? '', r.resolution ?? ''].map(cell).join(';'))
  const body = '﻿' + [head.map(cell).join(';'), ...lines].join('\r\n')
  return new Response(body, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="infogerance-${du}-${au}.csv"`, 'Cache-Control': 'no-store' } })
}
