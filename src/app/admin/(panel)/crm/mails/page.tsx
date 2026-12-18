import { redirect } from 'next/navigation'
import { can, getAccess } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { loadMembers } from '@/lib/teamdata'
import MailForm, { type MailRow } from './MailForm'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'CRM : e-mails de prospection' }

export default async function Mails({ searchParams }: { searchParams: Promise<{ ouvert?: string; vue?: string }> }) {
  const a = await getAccess()
  if (!a) redirect('/admin/login')
  if (!can(a, 'commercial.mails.voir')) redirect('/admin/crm')
  const sp = await searchParams
  const db = (await sessionClient())!
  const [{ data }, { members }] = await Promise.all([db.from('crm_emails').select('*').order('created_at', { ascending: false }).limit(200), loadMembers(db)])
  const all = (data ?? []) as (MailRow & { id: string; status: string })[]
  const vue = sp.vue === 'envoyes' ? 'envoyes' : 'brouillons'
  const shown = all.filter((m) => (vue === 'envoyes' ? m.status === 'envoye' : m.status !== 'envoye'))
  const mem = members.filter((m) => m.email).map((m) => ({ email: m.email as string, name: m.full_name || (m.email as string) }))
  const send = can(a, 'commercial.mails.envoyer')
  const write = can(a, 'commercial.mails.modifier')
  return (
    <div className="stack" style={{ gap: 14 }}>
      <nav className="tk-tabs" aria-label="Vue">
        <a href="/admin/crm/mails" aria-current={vue === 'brouillons' ? 'page' : undefined}>Brouillons ({all.filter((m) => m.status !== 'envoye').length})</a>
        <a href="/admin/crm/mails?vue=envoyes" aria-current={vue === 'envoyes' ? 'page' : undefined}>Envoyés ({all.filter((m) => m.status === 'envoye').length})</a>
      </nav>
      {write && vue === 'brouillons' && <MailForm members={mem} canSend={false} mail={{ to_name: null, to_email: null, cc_emails: [], subject: '', body: '' }} />}
      {shown.length === 0 && <p className="a-empty a-card">{vue === 'envoyes' ? 'Aucun e-mail envoyé pour le moment.' : 'Aucun brouillon pour le moment. Les brouillons préparés pour les pistes arrivent ici : vous les relisez, les modifiez, ajoutez des personnes en copie et les envoyez d’un clic.'}</p>}
      {shown.map((m) => <MailForm key={m.id} mail={m} members={mem} canSend={send} open={sp.ouvert === m.id} />)}
    </div>
  )
}
