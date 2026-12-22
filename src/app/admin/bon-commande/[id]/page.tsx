import { notFound } from 'next/navigation'
import { requirePerm } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { PurchaseDoc, type PurchaseOrder } from '@/components/LogisticsDoc'
import { getStamp } from '@/lib/stamp'
import PrintButton from '@/components/PrintButton'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Bon de commande', robots: { index: false } }

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ embed?: string }> }) {
  const { embed } = await searchParams
  await requirePerm('compta.compta.voir')
  const { id } = await params
  const db = (await sessionClient())!
  const { data } = await db.from('acc_purchase_orders').select('*').eq('id', id).maybeSingle()
  if (!data) notFound()
  return (
    <main style={{ background: '#E9ECF1', padding: '18px 8px', minHeight: '100vh' }}>
      {!embed && <div className="qd-bar"><strong>Bon de commande · {data.number}</strong><PrintButton /></div>}
      <PurchaseDoc p={data as unknown as PurchaseOrder} stamp={await getStamp()} />
    </main>
  )
}
