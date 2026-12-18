import { redirect } from 'next/navigation'
import Link from 'next/link'
import { can, getAccess } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { loadMembers } from '@/lib/teamdata'
import { getMailSignature } from '@/lib/stamp'
import MailForm, { type MailRow } from './MailForm'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'CRM : e-mails de prospection' }

type Row = MailRow & { id: string; status: string; created_at: string; origin: string; crm_leads: { name: string } | null }
const ORIGIN: Record<string, string> = { ia: 'Préparé par l’IA', import: 'Repris d’Outlook', manuel: 'Rédigé à la main' }
const fmt = (d: string) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Africa/Abidjan' })

export default async function Mails({ searchParams }: { searchParams: Promise<{ ouvert?: string; vue?: string; nouveau?: string; q?: string }> }) {
  const a = await getAccess()
  if (!a) redirect('/admin/login')
  if (!can(a, 'commercial.mails.voir')) redirect('/admin/crm')
  const sp = await searchParams
  const db = (await sessionClient())!
  const [{ data }, { members }] = await Promise.all([db.from('crm_emails').select('*, crm_leads(name)').order('created_at', { ascending: false }).limit(300), loadMembers(db)])
  const all = (data ?? []) as unknown as Row[]
  const vue = sp.vue === 'envoyes' ? 'envoyes' : sp.vue === 'echec' ? 'echec' : 'brouillons'
  const count = { brouillons: all.filter((m) => m.status === 'brouillon').length, echec: all.filter((m) => m.status === 'echec').length, envoyes: all.filter((m) => m.status === 'envoye').length }
  const term = (sp.q ?? '').toLowerCase()
  const shown = all.filter((m) => (vue === 'envoyes' ? m.status === 'envoye' : vue === 'echec' ? m.status === 'echec' : m.status === 'brouillon') && (!term || `${m.subject} ${m.to_email ?? ''} ${m.to_name ?? ''}`.toLowerCase().includes(term)))
  const mem = members.filter((m) => m.email).map((m) => ({ email: m.email as string, name: m.full_name || (m.email as string) }))
  const sig = await getMailSignature()
  const send = can(a, 'commercial.mails.envoyer')
  const write = can(a, 'commercial.mails.modifier')
  const href = (o: Record<string, string | undefined>) => { const u = new URLSearchParams(); for (const [k, v] of Object.entries({ vue: vue === 'brouillons' ? undefined : vue, q: sp.q, ...o })) if (v) u.set(k, v); const x = u.toString(); return `/admin/crm/mails${x ? `?${x}` : ''}` }
  const creating = write && sp.nouveau === '1'
  const current = creating ? null : (all.find((m) => m.id === sp.ouvert) ?? shown[0] ?? null)

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="crm-kpis">
        <Link href={href({ vue: undefined, ouvert: undefined })} className="crm-kpi k-info" aria-current={vue === 'brouillons' ? 'page' : undefined}><strong>{count.brouillons}</strong><span>Brouillons à relire</span></Link>
        <Link href={href({ vue: 'echec', ouvert: undefined })} className="crm-kpi k-late" aria-current={vue === 'echec' ? 'page' : undefined}><strong>{count.echec}</strong><span>Non partis</span></Link>
        <Link href={href({ vue: 'envoyes', ouvert: undefined })} className="crm-kpi k-ok" aria-current={vue === 'envoyes' ? 'page' : undefined}><strong>{count.envoyes}</strong><span>Envoyés</span></Link>
      </div>
      <div className="crm-split">
        <div className="stack" style={{ gap: 8 }} role="region" aria-label="Liste des e-mails">
          <form method="get" className="crm-bar" style={{ padding: 8 }}>
            {vue !== 'brouillons' && <input type="hidden" name="vue" value={vue} />}
            <label className="grow">Rechercher<input name="q" defaultValue={sp.q ?? ''} placeholder="Objet ou destinataire" /></label>
            <button className="btn small" type="submit">OK</button>
          </form>
          {write && <Link className="btn small" href={href({ nouveau: '1', ouvert: undefined })} style={{ textAlign: 'center' }}>+ Nouveau mail</Link>}
          <div className="crm-mlist">
            {shown.length === 0 && <p className="a-empty a-card" style={{ padding: 14 }}>{vue === 'envoyes' ? 'Aucun e-mail envoyé pour le moment.' : vue === 'echec' ? 'Aucun e-mail en échec.' : 'Aucun brouillon. Les mails préparés pour les pistes arrivent ici.'}</p>}
            {shown.map((m) => (
              <Link key={m.id} href={href({ ouvert: m.id })} className={`crm-mitem${m.status === 'envoye' ? ' sent' : m.status === 'echec' ? ' fail' : ''}`} aria-current={current?.id === m.id ? 'true' : undefined}>
                <strong>{m.subject || 'Sans objet'}</strong>
                <span>{m.to_name || m.to_email || 'Sans destinataire'}</span>
                <span>{fmt(m.sent_at ?? m.created_at)} · {ORIGIN[m.origin] ?? m.origin}{m.crm_leads ? ` · ${m.crm_leads.name.split(' — ')[0]}` : ''}</span>
              </Link>
            ))}
          </div>
        </div>
        <section>
          {creating && <MailForm key="new" signature={sig} members={mem} canSend={false} mail={{ to_name: null, to_email: null, cc_emails: [], subject: '', body: '' }} />}
          {current && <MailForm key={current.id} signature={sig} mail={current} members={mem} canSend={send} info={`${ORIGIN[current.origin] ?? current.origin}${current.crm_leads ? ` · Piste : ${current.crm_leads.name}` : ''}`} />}
          {!creating && !current && <p className="a-empty a-card" style={{ padding: 20 }}>Choisissez un e-mail dans la liste pour le relire, le modifier et l’envoyer.</p>}
        </section>
      </div>
    </div>
  )
}
