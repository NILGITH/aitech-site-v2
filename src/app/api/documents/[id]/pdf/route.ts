import { can, getAccess } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { quotePdf } from '@/lib/quotepdf'
import { getSignature, getStamp } from '@/lib/stamp'
import type { Quote } from '@/lib/quotes'

export const dynamic = 'force-dynamic'

/** Télécharge la facture proforma en PDF (réservé aux utilisateurs ayant accès aux devis). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await getAccess()
  if (!a || !can(a, 'devis.documents.voir')) return new Response('Accès refusé', { status: 403 })
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response('Introuvable', { status: 404 })
  const db = await sessionClient()
  const { data } = db ? await db.from('quotes').select('*, items:quote_items(*)').eq('id', id).maybeSingle() : { data: null }
  if (!data) return new Response('Introuvable', { status: 404 })
  const q = { ...data, items: [...(data.items ?? [])].sort((x: { position: number }, y: { position: number }) => x.position - y.position) } as Quote
  const [stamp, sig] = await Promise.all([getStamp(), getSignature()])
  const pdf = await quotePdf(q, stamp, sig.name)
  const name = q.number.replace(/[^A-Za-z0-9._-]+/g, '_')
  return new Response(Buffer.from(pdf), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${name}.pdf"`, 'Cache-Control': 'private, no-store' } })
}
