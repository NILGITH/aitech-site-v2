import { notFound } from 'next/navigation'
import { requirePerm } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { DeliveryDoc, type DeliveryNote } from '@/components/LogisticsDoc'
import { getStamp } from '@/lib/stamp'
import PrintButton from '@/components/PrintButton'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Bordereau de livraison', robots: { index: false } }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requirePerm('compta.compta.voir')
  const { id } = await params
  const db = (await sessionClient())!
  const { data } = await db.from('acc_delivery_notes').select('*, invoice:acc_invoices(number)').eq('id', id).maybeSingle()
  if (!data) notFound()
  const d = { ...data, invoice_number: (data.invoice as { number?: string } | null)?.number ?? null } as unknown as DeliveryNote
  return (
    <main style={{ background: '#E9ECF1', padding: '18px 8px', minHeight: '100vh' }}>
      <div className="qd-bar"><strong>Bordereau · {d.number}</strong><PrintButton /></div>
      <DeliveryDoc d={d} stamp={await getStamp()} />
    </main>
  )
}
