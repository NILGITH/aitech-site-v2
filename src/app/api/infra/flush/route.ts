import { rpc, tell, PRIORITIES, KINDS, getKinds } from '@/lib/infra'
import { SITE_URL, ADMIN_URL } from '@/lib/site'

export const dynamic = 'force-dynamic'

type Item = { ticket_id: string; number: string; subject: string; kind: string; priority: string; requester: string; phone: string | null; client: string | null; tech: { name: string; email: string | null; phone: string | null } }

/** Envoie les notifications d'assignation automatique en attente (appelé par la base chaque minute). Sans effet s'il n'y a rien à envoyer. */
async function flush() {
  await getKinds()
  const items = (await rpc<Item[]>('infra_outbox_take', {})) ?? []
  for (const i of items) {
    tell(i.tech, `Ticket ${i.number} confié à l’équipe maintenance`, `Ticket à traiter : ${i.number}`,
      [`Aucun technicien n’a été assigné en 10 minutes : ce ticket est confié à toute l’équipe maintenance. Le premier qui répond le prend en charge.`, i.subject],
      'infra_assign_auto', { label: 'Ouvrir le ticket', url: `${ADMIN_URL}/admin/infogerance/${i.ticket_id}` },
      { wa: 'always', facts: [['Ticket', i.number], ['Type', KINDS[i.kind] ?? i.kind], ['Priorité', PRIORITIES[i.priority] ?? i.priority], ['Client', i.client ?? 'Particulier'], ['Contact', `${i.requester}${i.phone ? ` · ${i.phone}` : ''}`]] })
  }
  return Response.json({ sent: items.length })
}
export const GET = flush
export const POST = flush
