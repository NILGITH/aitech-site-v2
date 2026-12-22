import { notFound } from 'next/navigation'
import { requirePerm } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import QuoteDoc from '@/components/QuoteDoc'
import { getStamp } from '@/lib/stamp'
import PrintButton from '@/components/PrintButton'
import type { Quote } from '@/lib/quotes'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Aperçu du document', robots: { index: false } }

export default async function Preview({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ embed?: string }> }) {
  const { embed } = await searchParams
  await requirePerm('devis.documents.voir')
  const { id } = await params
  const db = (await sessionClient())!
  const { data } = await db.from('quotes').select('*, items:quote_items(*)').eq('id', id).maybeSingle()
  if (!data) notFound()
  const q = { ...data, items: [...(data.items ?? [])].sort((a: { position: number }, b: { position: number }) => a.position - b.position) } as Quote
  return (
    <main style={{ background: '#E9ECF1', padding: '18px 8px', minHeight: '100vh' }}>
      {!embed && <div className="qd-bar"><strong>Aperçu · {q.number}{q.status === 'brouillon' ? ' (brouillon)' : ''}</strong><PrintButton /></div>}
      <QuoteDoc q={q} stamp={await getStamp()} />
    </main>
  )
}
