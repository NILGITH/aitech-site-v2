import { can, getAccess } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { frDate, letterRef, letterTag, type Letter } from '@/lib/letters'
import { letterPdf } from '@/lib/letterpdf'
import { getSignature, getStamp } from '@/lib/stamp'

export const dynamic = 'force-dynamic'

/** Aperçu / téléchargement du courrier en PDF (signature et cachet seulement une fois validé). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await getAccess()
  if (!a || !(can(a, 'courriers') || can(a, 'courriers_valider'))) return new Response('Accès refusé', { status: 403 })
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response('Introuvable', { status: 404 })
  const db = await sessionClient()
  const { data } = db ? await db.from('letters').select('*').eq('id', id).maybeSingle() : { data: null }
  if (!data) return new Response('Introuvable', { status: 404 })
  const l = data as Letter
  const signed = l.status === 'valide' || l.status === 'envoye'
  const [sig, stamp] = await Promise.all([getSignature(), getStamp()])
  const pdf = await letterPdf({ number: l.number, client_name: l.client_name, recipient_name: l.recipient_name, subject: l.subject, body: l.body, date: frDate(signed ? l.validated_at : null), signed, ref: letterRef(l.client_name || l.recipient_name || '', signed ? l.validated_at : null), tag: l.tag?.trim() || letterTag(l.subject, l.body, l.kind) }, { name: sig.name, title: sig.title, signatureUrl: sig.url, stampUrl: stamp })
  return new Response(Buffer.from(pdf), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${letterRef(l.client_name || l.recipient_name || '', signed ? l.validated_at : null)}.pdf"`, 'Cache-Control': 'private, no-store' } })
}
