import { redirect } from 'next/navigation'
import { can, getAccess } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { today } from '@/lib/tasks'
import { CLIENT_TYPES, LEAD_KINDS, LEAD_STATUS, PROSPECT_STATUS, type Lead } from '@/lib/commercial'
import { addLeadNote, decideSuggestion, deleteLead, leadToTask, setLeadStatus, setProspectStatus } from '@/app/commercial-actions'
import { createQuoteFromLead } from '@/app/devis-actions'
import Link from 'next/link'
import { CompetitorForm, LeadForm, ProspectForm } from './Forms'

export const metadata = { title: 'Espace commercial' }
type Prospect = { client_type: string; origin_detail: string | null; id: string; name: string; platform: string | null; profile_url: string | null; contact_name: string | null; note: string | null; status: keyof typeof PROSPECT_STATUS; followup_on: string | null }
type Competitor = { id: string; name: string; role: string | null; summary: string | null; threat: string | null; signal: string | null; signal_on: string | null }
type Activity = { lead_id: string; kind: string; body: string; by_name: string | null; created_at: string }
const VUES = { pipeline: 'Pipeline', prospection: 'Prospection réseaux sociaux', veille: 'Veille concurrentielle', methode: 'Méthode' } as const
const fr = (d: string | null) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '')
const tone = (s: string) => (s === 'gagne' || s === 'converti' ? 'fait' : s === 'a_relancer' ? 'late' : s === 'clos' || s === 'perdu' ? 'bloque' : 'en_cours')

export default async function Commercial({ searchParams }: { searchParams: Promise<{ vue?: string; statut?: string; nature?: string; client?: string }> }) {
  const a = await getAccess()
  if (!a) redirect('/equipe/login')
  if (!can(a, 'commercial')) redirect('/equipe')
  const sp = await searchParams
  const vue = (sp.vue && sp.vue in VUES ? sp.vue : 'pipeline') as keyof typeof VUES
  const db = (await sessionClient())!
  const write = can(a, 'commercial.pipeline.modifier')
  const t = today()
  const q = (o: Record<string, string | undefined>) => { const u = new URLSearchParams(); for (const [k, v] of Object.entries({ vue, ...sp, ...o })) if (v) u.set(k, v); return `/equipe/commercial?${u}` }

  const [{ data: ls }, { data: ps }, { data: cs }, { data: acts }] = await Promise.all([
    can(a, 'commercial.pipeline.voir') ? db.from('crm_leads').select('*').order('followup_on', { ascending: true, nullsFirst: false }).order('deadline', { ascending: true, nullsFirst: false }).limit(500) : { data: [] },
    can(a, 'commercial.prospection.voir') ? db.from('crm_prospects').select('*').order('created_at', { ascending: false }).limit(300) : { data: [] },
    can(a, 'commercial.veille.voir') ? db.from('crm_competitors').select('*').order('name') : { data: [] },
    vue === 'pipeline' && can(a, 'commercial.pipeline.voir') ? db.from('crm_activities').select('lead_id, kind, body, by_name, created_at').order('created_at', { ascending: false }).limit(400) : { data: [] },
  ])
  const leads = (ls ?? []) as Lead[]
  const prospects = (ps ?? []) as Prospect[]
  const comps = (cs ?? []) as Competitor[]
  const actsBy = new Map<string, Activity[]>()
  for (const x of (acts ?? []) as Activity[]) actsBy.set(x.lead_id, [...(actsBy.get(x.lead_id) ?? []), x])

  const count = (s: string) => leads.filter((l) => l.status === s).length
  const Decide = ({ id, table }: { id: string; table: 'lead' | 'prospect' }) => (
    <form action={decideSuggestion} className="row" style={{ gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="table" value={table} />
      <button className="btn small" name="decision" value="valider" type="submit">Valider</button>
      {table === 'lead' && can(a, 'taches') && <button className="btn small" name="decision" value="tache" type="submit">Valider et créer la tâche</button>}
      <button className="btn small dark" name="decision" value="refuser" type="submit">Écarter</button>
    </form>
  )
  const due = leads.filter((l) => l.followup_on && l.followup_on <= t && !['clos', 'gagne'].includes(l.status))
  const proposed = leads.filter((l) => l.status === 'propose')
  const proposedP = prospects.filter((p) => p.status === 'propose')
  const shown = leads.filter((l) => l.status !== 'propose' && (!sp.statut || l.status === sp.statut) && (!sp.client || l.client_type === sp.client) && (!sp.nature || l.kind === sp.nature))

  return (
    <div className="stack" style={{ gap: 22 }}>
      <div className="a-head"><div><h1 className="h2">Espace commercial AITECH</h1>
        <p>Pistes, relances, prospection sur les réseaux sociaux et veille sur les concurrents d’AITECH, au même endroit que vos tâches.</p></div></div>

      <nav className="tk-tabs" aria-label="Sections">
        {Object.entries(VUES).map(([k, v]) => <a key={k} href={`/equipe/commercial?vue=${k}`} aria-current={vue === k ? 'page' : undefined}>{v}</a>)}
      </nav>

      {vue === 'pipeline' && (<>
        <div className="tk-grid">
          {([['a_relancer', 'À relancer'], ['brouillon', 'Brouillons prêts'], ['envoye', 'Envoyés'], ['repondu', 'Répondus'], ['qualifie', 'Qualifiées'], ['proposition', 'Devis envoyés'], ['gagne', 'Gagnés'], ['clos', 'Clos']] as const).map(([k, label]) => (
            <a key={k} href={q({ statut: k })} className="a-card" style={{ padding: 14, textDecoration: 'none' }}><strong style={{ fontSize: 26 }}>{count(k)}</strong><p className="muted" style={{ margin: 0 }}>{label}</p></a>
          ))}
        </div>
        {due.length > 0 && <p className="notice"><strong>{due.length} relance{due.length > 1 ? 's' : ''} à faire aujourd’hui ou en retard</strong> : {due.slice(0, 4).map((l) => l.name.split(' — ')[0]).join(', ')}{due.length > 4 ? '…' : ''}</p>}
        {proposed.length > 0 && write && (
          <div className="a-card" style={{ padding: 14 }}>
            <strong>{proposed.length} suggestion{proposed.length > 1 ? 's' : ''} des IA à valider</strong>
            <div className="stack" style={{ gap: 10, marginTop: 8 }}>{proposed.map((l) => (
              <div key={l.id} style={{ borderTop: '1px solid var(--line, #e5e5e5)', paddingTop: 8 }}>
                <strong>{l.name}</strong> <span className="muted">· {CLIENT_TYPES[l.client_type]} · {LEAD_KINDS[l.kind]}{l.deadline ? ` · limite ${fr(l.deadline)}` : ''}</span>
                {l.note && <p style={{ margin: '4px 0 0' }}>{l.note}</p>}
                {(l.contact_name || l.contact_email || l.contact_phone) && <p className="muted" style={{ margin: '2px 0 0' }}>{[l.contact_name, l.contact_email, l.contact_phone].filter(Boolean).join(' · ')}</p>}
                <p className="muted" style={{ margin: '2px 0 0' }}>Source : {l.origin_detail || 'IA'}{l.source_url && <> · <a href={l.source_url} target="_blank" rel="noopener noreferrer">voir</a></>}</p>
                <Decide id={l.id} table="lead" />
              </div>))}</div>
          </div>
        )}
        {write && <LeadForm label="Ajouter une piste" />}
        <nav className="tk-tabs" aria-label="Statut">
          <a href={q({ statut: undefined })} aria-current={!sp.statut ? 'page' : undefined}>Tous les statuts</a>
          {Object.entries(LEAD_STATUS).filter(([k]) => k !== 'propose').map(([k, v]) => <a key={k} href={q({ statut: k })} aria-current={sp.statut === k ? 'page' : undefined}>{v}</a>)}
        </nav>
        <nav className="tk-tabs" aria-label="Type de client">
          <a href={q({ client: undefined })} aria-current={!sp.client ? 'page' : undefined}>Tous les clients</a>
          {Object.entries(CLIENT_TYPES).map(([k, v]) => <a key={k} href={q({ client: k })} aria-current={sp.client === k ? 'page' : undefined}>{v}</a>)}
        </nav>
        <nav className="tk-tabs" aria-label="Nature">
          <a href={q({ nature: undefined })} aria-current={!sp.nature ? 'page' : undefined}>Toutes les natures</a>
          {Object.entries(LEAD_KINDS).map(([k, v]) => <a key={k} href={q({ nature: k })} aria-current={sp.nature === k ? 'page' : undefined}>{v}</a>)}
        </nav>
        <div className="stack" style={{ gap: 10 }}>
          {shown.length === 0 && <p className="a-empty a-card">Aucune piste pour ce filtre.</p>}
          {shown.map((l) => {
            const late = l.followup_on && l.followup_on <= t && !['clos', 'gagne'].includes(l.status)
            const hist = actsBy.get(l.id) ?? []
            return (
              <details key={l.id} className="a-card" style={{ padding: 12 }}>
                <summary style={{ cursor: 'pointer' }}>
                  <strong>{l.name}</strong><br />
                  <span className={`tk-tag ${tone(l.status)}`}>{LEAD_STATUS[l.status]}</span> <span className="muted">· {CLIENT_TYPES[l.client_type]} · {LEAD_KINDS[l.kind]}{l.deadline ? ` · limite ${fr(l.deadline)}` : ''}{l.origin === 'ia' ? ' · trouvée par l’IA' : ''}</span>
                  {l.followup_on && <span className={`tk-tag ${late ? 'late' : 'en_cours'}`} style={{ marginLeft: 6 }}>{late ? 'Relance due' : 'Relance'} {fr(l.followup_on)}</span>}
                </summary>
                <div className="stack" style={{ gap: 10, marginTop: 10 }}>
                  {l.note && <p style={{ margin: 0 }}>{l.note}</p>}
                  {(l.contact_name || l.contact_email || l.contact_phone || l.source_url) && <p className="muted" style={{ margin: 0 }}>{[l.contact_name, l.contact_email, l.contact_phone].filter(Boolean).join(' · ')}{l.source_url && <> · <a href={l.source_url} target="_blank" rel="noopener noreferrer">Voir l’avis</a></>}</p>}
                  {write && (
                    <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <form action={setLeadStatus} className="row" style={{ gap: 6 }}>
                        <input type="hidden" name="id" value={l.id} />
                        <select name="status" defaultValue={l.status} aria-label="Nouveau statut">{Object.entries(LEAD_STATUS).filter(([k]) => k !== 'propose').map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                        <input name="followup_on" type="date" aria-label="Prochaine relance" />
                        <button className="btn small" type="submit">Changer le statut</button>
                      </form>
                      {l.quote_id ? <Link className="btn small" href={`/admin/documents/${l.quote_id}`}>Voir le devis</Link> : can(a, 'devis.documents.creer') && <form action={createQuoteFromLead}><input type="hidden" name="lead" value={l.id} /><button className="btn small" type="submit">Créer le devis</button></form>}
                      {can(a, 'taches') && <form action={leadToTask}><input type="hidden" name="id" value={l.id} /><button className="btn small" type="submit">Convertir en tâche</button></form>}
                      {can(a, 'commercial.pipeline.supprimer') && <form action={deleteLead}><input type="hidden" name="id" value={l.id} /><button className="btn small dark" type="submit">Supprimer</button></form>}
                    </div>
                  )}
                  {write && <LeadForm lead={l} label="Modifier la fiche" />}
                  {write && (
                    <form action={addLeadNote} className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                      <input type="hidden" name="id" value={l.id} />
                      <select name="kind" aria-label="Type"><option value="note">Note</option><option value="email">E-mail</option><option value="appel">Appel</option></select>
                      <input name="body" required minLength={2} maxLength={1000} placeholder="Ce qui s’est passé (réponse reçue, appel…)" style={{ flex: 1, minWidth: 220 }} />
                      <button className="btn small" type="submit">Ajouter au suivi</button>
                    </form>
                  )}
                  {hist.length > 0 && <ul className="muted" style={{ margin: 0, paddingLeft: 18 }}>{hist.slice(0, 8).map((x, i) => <li key={i}>{fr(x.created_at.slice(0, 10))} · {x.body}{x.by_name ? ` (${x.by_name})` : ''}</li>)}</ul>}
                </div>
              </details>
            )
          })}
        </div>
      </>)}

      {vue === 'prospection' && (<>
        <div className="tk-grid">{Object.entries(PROSPECT_STATUS).filter(([k]) => k !== 'propose').map(([k, v]) => <div key={k} className="a-card" style={{ padding: 14 }}><strong style={{ fontSize: 26 }}>{prospects.filter((p) => p.status === k).length}</strong><p className="muted" style={{ margin: 0 }}>{v}</p></div>)}</div>
        {proposedP.length > 0 && can(a, 'commercial.pipeline.modifier') && (
          <div className="a-card" style={{ padding: 14 }}>
            <strong>{proposedP.length} prospect{proposedP.length > 1 ? 's' : ''} proposé{proposedP.length > 1 ? 's' : ''} par les IA à valider</strong>
            <div className="stack" style={{ gap: 10, marginTop: 8 }}>{proposedP.map((p) => (
              <div key={p.id}><strong>{p.name}</strong> <span className="muted">{[p.platform, p.contact_name].filter(Boolean).join(' · ')}</span>
                {p.note && <p style={{ margin: '4px 0 0' }}>{p.note}</p>}
                {p.profile_url && <p style={{ margin: '2px 0 0' }}><a href={p.profile_url} target="_blank" rel="noopener noreferrer">Voir le profil</a></p>}
                <Decide id={p.id} table="prospect" /></div>))}</div>
          </div>
        )}
        {can(a, 'commercial.prospection.modifier') && <ProspectForm />}
        <div className="stack" style={{ gap: 10 }}>
          {prospects.filter((p) => p.status !== 'propose').length === 0 && <p className="a-empty a-card">Aucun prospect pour le moment.</p>}
          {prospects.filter((p) => p.status !== 'propose').map((p) => (
            <div key={p.id} className="a-card" style={{ padding: 12 }}>
              <strong>{p.name}</strong> <span className="muted">{p.client_type === 'particulier' ? 'Particulier' : 'Entreprise'} ·</span> <span className={`tk-tag ${tone(p.status)}`}>{PROSPECT_STATUS[p.status]}</span> <span className="muted">{[p.platform, p.contact_name].filter(Boolean).join(' · ')}</span>
              {p.followup_on && <span className={`tk-tag ${p.followup_on <= t ? 'late' : 'en_cours'}`} style={{ marginLeft: 6 }}>Relance {fr(p.followup_on)}</span>}
              {p.note && <p style={{ margin: '6px 0 0' }}>{p.note}</p>}
              {p.profile_url && <p style={{ margin: '4px 0 0' }}><a href={p.profile_url} target="_blank" rel="noopener noreferrer">Voir le profil</a></p>}
              {can(a, 'commercial.prospection.modifier') && (
                <form action={setProspectStatus} className="row" style={{ gap: 6, marginTop: 8 }}>
                  <input type="hidden" name="id" value={p.id} />
                  <select name="status" defaultValue={p.status} aria-label="Étape">{Object.entries(PROSPECT_STATUS).filter(([k]) => k !== 'propose').map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                  <button className="btn small" type="submit">Changer l’étape</button>
                </form>
              )}
            </div>
          ))}
        </div>
      </>)}

      {vue === 'veille' && (<>
        {can(a, 'commercial.veille.modifier') && <CompetitorForm />}
        <div className="tk-grid">
          {comps.length === 0 && <p className="a-empty a-card">Aucun concurrent suivi.</p>}
          {comps.map((c) => (
            <div key={c.id} className="a-card" style={{ padding: 14 }}>
              <strong>{c.name}</strong>{c.role && <p className="muted" style={{ margin: '2px 0 6px' }}>{c.role}</p>}
              {c.summary && <p style={{ margin: '0 0 6px' }}>{c.summary}</p>}
              {c.threat && <p style={{ margin: '0 0 6px' }}><strong>Menace :</strong> {c.threat}</p>}
              {c.signal && <p style={{ margin: 0 }}><strong>Signal{c.signal_on ? ` (${fr(c.signal_on)})` : ''} :</strong> {c.signal}</p>}
            </div>
          ))}
        </div>
      </>)}

      {vue === 'methode' && (
        <div className="a-card" style={{ padding: 16 }}>
          <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 8 }}>
            <li>La veille quotidienne repère des pistes (marchés publics, entreprises, événements, recrutements) pour AITECH.</li>
            <li>Chaque piste est qualifiée, puis un brouillon d’e-mail est préparé : rien n’est jamais envoyé automatiquement.</li>
            <li>Vous validez, vous envoyez, puis passez la piste en « Envoyé » : la relance est fixée à J+5.</li>
            <li>Pour les réseaux sociaux : relance à J+3 après un premier contact, puis à J+7 une fois la discussion engagée.</li>
            <li>Les IA proposent des pistes et des prospects : ils arrivent en « suggestions à valider », vous les validez ou les écartez avant qu’ils n’entrent dans le suivi.</li>
            <li>Une fois la piste qualifiée, « Créer le devis » prépare le devis lié à la piste ; l’acceptation du devis et la facture restent suivies dans Devis et Comptabilité.</li>
            <li>Les réponses sont suivies à la main ; « Convertir en tâche » place la piste dans votre journée, à la date de relance ou à la date limite.</li>
          </ol>
        </div>
      )}
    </div>
  )
}
