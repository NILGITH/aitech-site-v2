import { notFound } from 'next/navigation'
import { publicClient } from '@/lib/supabase'
import QuoteDoc from '@/components/QuoteDoc'
import { getStamp } from '@/lib/stamp'
import PrintButton from '@/components/PrintButton'
import AcceptForm from './AcceptForm'
import type { Quote } from '@/lib/quotes'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Votre document AITECH', robots: { index: false, follow: false } }

export default async function PublicDoc({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  if (!/^[a-f0-9]{64}$/.test(token)) notFound()
  const db = publicClient()
  if (!db) notFound()
  const { data } = await db.rpc('quote_public', { p_token: token })
  if (!data) notFound()
  const q = data as Quote
  return (
    <main style={{ background: '#E9ECF1', padding: '18px 8px 40px', minHeight: '100vh' }}>
      <div className="qd-bar">
        <strong>{q.kind === 'devis' ? 'Votre devis' : 'Votre facture proforma'} · {q.number}</strong>
        <PrintButton />
      </div>
      <QuoteDoc q={q} stamp={await getStamp()} />
      <div className="qd-bar no-print" style={{ marginTop: 18 }}>
        {q.status === 'envoye' ? <AcceptForm token={token} /> : q.status === 'accepte' ? <p className="notice">Bon pour accord enregistré{q.accepted_by ? ` (${q.accepted_by})` : ''}. Merci !</p> : <p className="notice err">Cette offre n’est plus valable. Contactez-nous pour en obtenir une nouvelle.</p>}
      </div>
    </main>
  )
}
