import { redirect } from 'next/navigation'
import { can, getAccess } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { today } from '@/lib/tasks'
import { CLIENT_TYPES, LEAD_KINDS, LEAD_STATUS, PROSPECT_STATUS, RUN_KINDS, RUN_STATUS, type Lead, type Run, type SearchSettings } from '@/lib/commercial'
import { addLeadNote, archiveLead, draftMailFromLead, decideSuggestion, deleteLead, leadToTask, setLeadStatus, setProspectStatus } from '@/app/commercial-actions'
import { createQuoteFromLead } from '@/app/devis-actions'
import Link from 'next/link'
import { CompetitorForm, LeadForm, ProspectForm } from './Forms'
import { RunButtons, SettingsForm } from './Auto'

type Prospect = { client_type: string; origin_detail: string | null; id: string; name: string; platform: string | null; profile_url: string | null; contact_name: string | null; note: string | null; status: keyof typeof PROSPECT_STATUS; followup_on: string | null }
type Competitor = { id: string; name: string; role: string | null; summary: string | null; threat: string | null; signal: string | null; signal_on: string | null }
type Activity = { lead_id: string; kind: string; body: string; by_name: string | null; created_at: string }
export type Vue = 'commercial' | 'suivi' | 'prospection' | 'veille'
export const PATHS: Record<string, string> = { commercial: '/admin/crm', suivi: '/admin/crm/suivi', prospection: '/admin/crm/prospection', veille: '/admin/crm/veille', mails: '/admin/crm/mails' }
const fr = (d: string | null) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '')
const tone = (s: string) => (s === 'gagne' || s === 'converti' ? 'fait' : s === 'a_relancer' ? 'late' : s === 'clos' || s === 'perdu' ? 'bloque' : 'en_cours')

export default async function CrmView({ vue, sp }: { vue: Vue; sp: { statut?: string; nature?: string; client?: string; q?: string } }) {
  const a = await getAccess()
  if (!a) redirect('/admin/login')
  if (!can(a, 'commercial')) redirect('/admin')
  const db = (await sessionClient())!
  const write = can(a, 'commercial.pipeline.modifier')
  const t = today()
  const q = (o: Record<string, string | undefined>) => { const u = new URLSearchParams(); for (const [k, v] of Object.entries({ ...sp, ...o })) if (v) u.set(k, v); const x = u.toString(); return `${PATHS[vue]}${x ? `?${x}` : ''}` }

  const [{ data: ls }, { data: ps }, { data: cs }, { data: acts }, { data: rs }, { data: cfgRow }] = await Promise.all([
    can(a, 'commercial.pipeline.voir') ? db.from('crm_leads').select('*').order('followup_on', { ascending: true, nullsFirst: false }).order('deadline', { ascending: true, nullsFirst: false }).limit(500) : { data: [] },
    can(a, 'commercial.prospection.voir') ? db.from('crm_prospects').select('*').order('created_at', { ascending: false }).limit(300) : { data: [] },
    can(a, 'commercial.veille.voir') ? db.from('crm_competitors').select('*').order('name') : { data: [] },
    vue === 'suivi' && can(a, 'commercial.pipeline.voir') ? db.from('crm_activities').select('lead_id, kind, body, by_name, created_at').order('created_at', { ascending: false }).limit(400) : { data: [] },
    vue !== 'veille' ? db.from('crm_search_runs').select('*').order('requested_at', { ascending: false }).limit(6) : { data: [] },
    vue === 'prospection' ? db.from('crm_search_settings').select('*').eq('id', 1).maybeSingle() : { data: null },
  ])
  const runs = (rs ?? []) as Run[]
  const cfg = cfgRow as SearchSettings | null
  const busy = runs.some((r) => r.status === 'demandee' || r.status === 'en_cours')
  const lastDone = runs.find((r) => r.status === 'terminee')
  const when = (d: string) => new Date(d).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Abidjan' })
  const leads = (ls ?? []) as Lead[]
  const prospects = (ps ?? []) as Prospect[]
  const comps = (cs ?? []) as Competitor[]
  const actsBy = new Map<string, Activity[]>()
  for (const x of (acts ?? []) as Activity[]) actsBy.set(x.lead_id, [...(actsBy.get(x.lead_id) ?? []), x])

  const count = (s: string) => leads.filter((l) => l.status === s && !l.archived_at).length
  const nArch = leads.filter((l) => l.archived_at).length
  const Decide = ({ id, table }: { id: string; table: 'lead' | 'prospect' }) => (
    <form action={decideSuggestion} className="row" style={{ gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="table" value={table} />
      <button className="btn small" name="decision" value="valider" type="submit">Valider</button>
      {table === 'lead' && can(a, 'taches') && <button className="btn small" name="decision" value="tache" type="submit">Valider et créer la tâche</button>}
      <button className="btn small dark" name="decision" value="refuser" type="submit">Écarter</button>
    </form>
  )
  const due = leads.filter((l) => !l.archived_at && l.followup_on && l.followup_on <= t && !['clos', 'gagne'].includes(l.status))
  const proposed = leads.filter((l) => l.status === 'propose')
  const proposedP = prospects.filter((p) => p.status === 'propose')
  const shown = leads.filter((l) => l.status !== 'propose' && (sp.statut === 'archivees' ? !!l.archived_at : !l.archived_at && (!sp.statut || l.status === sp.statut)) && (!sp.client || l.client_type === sp.client) && (!sp.nature || l.kind === sp.nature) && (!sp.q || `${l.name} ${l.note ?? ''} ${l.contact_name ?? ''} ${l.contact_email ?? ''}`.toLowerCase().includes(sp.q.toLowerCase())))

  const RunPanel = write ? (
    <section className="crm-run" aria-label="Recherche automatique">
      <div className="crm-run-info">
        <strong>{busy ? (runs.find((r) => r.status === 'en_cours') ? 'Exécution en cours…' : 'Exécution demandée, en attente de démarrage') : 'Recherche et mise à jour automatiques'}</strong>
        <span>{lastDone ? `Dernière exécution terminée le ${when(lastDone.finished_at ?? lastDone.requested_at)} : ${lastDone.added} nouvelle${lastDone.added > 1 ? 's' : ''} piste${lastDone.added > 1 ? 's' : ''}, ${lastDone.updated} mise${lastDone.updated > 1 ? 's' : ''} à jour.` : 'Chaque jour ouvré, la recherche propose de nouvelles pistes et met à jour celles qui existent déjà.'}</span>
      </div>
      <RunButtons busy={busy} />
    </section>
  ) : null

  return (
    <div className="stack" style={{ gap: 18 }}>
      {vue === 'commercial' && (<>
        {RunPanel}
        <div className="crm-kpis">
          {([['a_relancer', 'À relancer', 'k-late'], ['brouillon', 'Brouillons prêts', 'k-info'], ['envoye', 'Envoyés', 'k-info'], ['repondu', 'Répondus', 'k-info'], ['qualifie', 'Qualifiées', 'k-warn'], ['proposition', 'Devis envoyés', 'k-warn'], ['gagne', 'Gagnés', 'k-ok'], ['clos', 'Clos', '']] as const).map(([k, label, c]) => (
            <a key={k} href={`${PATHS.suivi}?statut=${k}`} className={`crm-kpi ${c}`}><strong>{count(k)}</strong><span>{label}</span></a>
          ))}
        </div>
        {due.length > 0 && <p className="notice"><strong>{due.length} relance{due.length > 1 ? 's' : ''} à faire aujourd’hui ou en retard</strong> : {due.slice(0, 4).map((l) => l.name.split(' — ')[0]).join(', ')}{due.length > 4 ? '…' : ''}</p>}
        {proposed.length > 0 && write && (
          <section className="crm-sugg">
            <strong>{proposed.length} suggestion{proposed.length > 1 ? 's' : ''} des IA à valider</strong>
            {proposed.map((l) => (
              <article key={l.id}>
                <span className="crm-title">{l.name}</span>
                <div className="crm-meta"><span>{CLIENT_TYPES[l.client_type]}</span><span>{LEAD_KINDS[l.kind]}</span>{l.deadline && <span>limite {fr(l.deadline)}</span>}</div>
                {l.note && <p style={{ margin: '6px 0 0' }}>{l.note}</p>}
                {(l.contact_name || l.contact_email || l.contact_phone) && <p className="muted" style={{ margin: '4px 0 0' }}>{[l.contact_name, l.contact_email, l.contact_phone].filter(Boolean).join(' · ')}</p>}
                <p className="muted" style={{ margin: '4px 0 0' }}>Source : {l.origin_detail || 'IA'}{l.source_url && <> · <a href={l.source_url} target="_blank" rel="noopener noreferrer">voir</a></>}</p>
                <Decide id={l.id} table="lead" />
              </article>))}
          </section>
        )}
        {write && <LeadForm label="Ajouter une piste" />}
      </>)}

      {vue === 'suivi' && (<>
        {RunPanel}
        <div className="crm-kpis">
          <a href={PATHS.suivi} className="crm-kpi" aria-current={!sp.statut ? 'page' : undefined}><strong>{leads.filter((l) => l.status !== 'propose' && !l.archived_at).length}</strong><span>Toutes les pistes</span></a>
          {([['a_relancer', 'À relancer', 'k-late'], ['brouillon', 'Brouillon prêt', 'k-info'], ['envoye', 'Envoyé', 'k-info'], ['repondu', 'Répondu', 'k-info'], ['qualifie', 'Qualifiée', 'k-warn'], ['proposition', 'Devis envoyé', 'k-warn'], ['gagne', 'Gagné', 'k-ok'], ['clos', 'Clos', '']] as const).map(([k, label, c]) => (
            <a key={k} href={q({ statut: k })} className={`crm-kpi ${c}`} aria-current={sp.statut === k ? 'page' : undefined}><strong>{count(k)}</strong><span>{label}</span></a>
          ))}
          <a href={q({ statut: 'archivees' })} className="crm-kpi" aria-current={sp.statut === 'archivees' ? 'page' : undefined}><strong>{nArch}</strong><span>Archivées</span></a>
        </div>
        <form method="get" action={PATHS.suivi} className="crm-bar">
          <label className="grow">Rechercher<input name="q" defaultValue={sp.q ?? ''} placeholder="Nom, contact, note…" /></label>
          <label>Statut<select name="statut" defaultValue={sp.statut ?? ''}><option value="">Tous</option>{Object.entries(LEAD_STATUS).filter(([k]) => k !== 'propose').map(([k, v]) => <option key={k} value={k}>{v}</option>)}<option value="archivees">Archivées</option></select></label>
          <label>Client<select name="client" defaultValue={sp.client ?? ''}><option value="">Tous</option>{Object.entries(CLIENT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Nature<select name="nature" defaultValue={sp.nature ?? ''}><option value="">Toutes</option>{Object.entries(LEAD_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <button className="btn small" type="submit">Filtrer</button>
          {(sp.q || sp.statut || sp.client || sp.nature) && <a className="btn small dark" href={PATHS.suivi}>Effacer</a>}
        </form>
        <p className="muted" style={{ margin: 0 }}>{shown.length} piste{shown.length > 1 ? 's' : ''}</p>
        <div className="crm-list">
          {shown.length === 0 && <p className="a-empty a-card">Aucune piste pour ce filtre.</p>}
          {shown.map((l) => {
            const done = l.status === 'clos' || !!l.archived_at
            const late = !done && !!l.followup_on && l.followup_on <= t && l.status !== 'gagne'
            const hist = actsBy.get(l.id) ?? []
            const contact = [l.contact_name, l.contact_email, l.contact_phone].filter(Boolean).join(' · ')
            const overdue = !done && !!l.deadline && l.deadline < t
            return (
              <details key={l.id} className={`crm-lead s-${l.status}${late ? ' late' : ''}${l.archived_at ? ' s-clos' : ''}`}>
                <summary>
                  <div>
                    <span className="crm-title">{l.name}</span>
                    <div className="crm-meta">
                      <span className="crm-chip">{CLIENT_TYPES[l.client_type]}</span>
                      <span className="crm-chip">{LEAD_KINDS[l.kind]}</span>
                      {l.deadline && <span className={`crm-chip${overdue ? ' bad' : ''}`}>{overdue ? 'Limite dépassée' : 'Limite'} · {fr(l.deadline)}</span>}
                      {l.origin === 'ia' && <span className="crm-chip ia">Trouvée par l’IA</span>}
                    </div>
                  </div>
                  <div className="crm-side">
                    {!done && l.followup_on && <span className={`tk-tag ${late ? 'late' : 'en_cours'}`}>{late ? 'Relance due' : 'Relance'} · {fr(l.followup_on)}</span>}
                    <span className={`tk-tag crm-state ${tone(l.status)}`}>{l.archived_at ? 'Archivée' : LEAD_STATUS[l.status]}</span>
                  </div>
                </summary>
                <div className="crm-body">
                  <div className="crm-col">
                    {l.note && <section className="crm-box"><h4>Résumé</h4><p>{l.note}</p></section>}
                    {(contact || l.source_url) && (
                      <section className="crm-box"><h4>Contact et source</h4>
                        <dl className="crm-dl">
                          {l.contact_name && <><dt>Nom</dt><dd>{l.contact_name}</dd></>}
                          {l.contact_email && <><dt>E-mail</dt><dd><a href={`mailto:${l.contact_email}`}>{l.contact_email}</a></dd></>}
                          {l.contact_phone && <><dt>Téléphone</dt><dd><a href={`tel:${l.contact_phone}`}>{l.contact_phone}</a></dd></>}
                          {l.source_url && <><dt>Source</dt><dd><a href={l.source_url} target="_blank" rel="noopener noreferrer">Voir l’avis</a>{l.origin_detail ? <span className="muted"> · {l.origin_detail}</span> : null}</dd></>}
                        </dl>
                      </section>
                    )}
                    <section className="crm-box"><h4>Historique</h4>
                      {hist.length === 0 ? <p className="muted">Aucun échange enregistré.</p> : <ul className="crm-hist">{hist.slice(0, 8).map((x, i) => <li key={i}><time>{fr(x.created_at.slice(0, 10))}</time><span>{x.body}{x.by_name ? <em> · {x.by_name}</em> : null}</span></li>)}</ul>}
                      {write && !done && (
                        <form action={addLeadNote} className="crm-note">
                          <input type="hidden" name="id" value={l.id} />
                          <select name="kind" aria-label="Type"><option value="note">Note</option><option value="email">E-mail</option><option value="appel">Appel</option></select>
                          <input name="body" required minLength={2} maxLength={1000} placeholder="Réponse reçue, appel, remarque…" />
                          <button className="btn small" type="submit">Ajouter</button>
                        </form>
                      )}
                    </section>
                  </div>
                  {write && done && (
                    <aside className="crm-actions">
                      <section className="crm-box lock"><h4>{l.archived_at ? 'Archivée' : 'Piste clôturée'}</h4>
                        <p>{l.archived_at ? `Archivée le ${fr(l.archived_at.slice(0, 10))}. Consultation seule.` : 'Cette piste n’est plus modifiable. Archivez-la pour la sortir du suivi courant.'}</p>
                        {!l.archived_at && <form action={archiveLead}><input type="hidden" name="id" value={l.id} /><button className="btn" type="submit" style={{ width: '100%' }}>Archiver</button></form>}
                      </section>
                    </aside>
                  )}
                  {write && !done && (
                    <aside className="crm-actions">
                      <section className="crm-box"><h4>Statut et relance</h4>
                        <form action={setLeadStatus} className="crm-status">
                          <input type="hidden" name="id" value={l.id} />
                          <label>Statut<select name="status" defaultValue={l.status}>{Object.entries(LEAD_STATUS).filter(([k]) => k !== 'propose').map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                          <label>Prochaine relance<input name="followup_on" type="date" /></label>
                          <button className="btn small" type="submit">Mettre à jour</button>
                        </form>
                      </section>
                      <section className="crm-box"><h4>Passer à l’action</h4>
                        <div className="crm-acts">
                          {can(a, 'commercial.mails.modifier') && <form action={draftMailFromLead}><input type="hidden" name="lead" value={l.id} /><button className="crm-act" type="submit">Préparer un mail</button></form>}
                          {l.quote_id ? <Link className="crm-act" href={`/admin/documents/${l.quote_id}`}>Voir le devis</Link> : can(a, 'devis.documents.creer') && <form action={createQuoteFromLead}><input type="hidden" name="lead" value={l.id} /><button className="crm-act" type="submit">Créer le devis</button></form>}
                          {can(a, 'taches') && <form action={leadToTask}><input type="hidden" name="id" value={l.id} /><button className="crm-act" type="submit">Convertir en tâche</button></form>}
                        </div>
                      </section>
                      <div className="crm-manage">
                        <LeadForm lead={l} label="Modifier la fiche" />
                        {can(a, 'commercial.pipeline.supprimer') && <form action={deleteLead}><input type="hidden" name="id" value={l.id} /><button className="crm-del" type="submit">Supprimer la piste</button></form>}
                      </div>
                    </aside>
                  )}
                </div>
              </details>
            )
          })}
        </div>
      </>)}

      {vue === 'prospection' && (<>
        {RunPanel}
        {cfg && can(a, 'commercial.prospection.modifier') && <SettingsForm cfg={cfg} />}
        {runs.length > 0 && (
          <section className="crm-panel"><h3>Dernières exécutions</h3>
            <ul className="crm-runs">{runs.map((r) => <li key={r.id}><span className={`tk-tag ${r.status === 'terminee' ? 'fait' : r.status === 'echec' ? 'late' : 'en_cours'}`}>{RUN_STATUS[r.status]}</span><strong>{RUN_KINDS[r.kind]}</strong><span className="muted">{when(r.requested_at)} · {r.trigger_by === 'planifie' ? 'planifiée' : `demandée par ${r.trigger_by}`}</span>{r.status === 'terminee' && <span>{r.added} ajoutée{r.added > 1 ? 's' : ''}, {r.updated} mise{r.updated > 1 ? 's' : ''} à jour</span>}{r.summary && <span className="muted">{r.summary}</span>}</li>)}</ul>
          </section>
        )}
        <div className="crm-kpis">{Object.entries(PROSPECT_STATUS).filter(([k]) => k !== 'propose').map(([k, v]) => <div key={k} className="crm-kpi"><strong>{prospects.filter((p) => p.status === k).length}</strong><span>{v}</span></div>)}</div>
        {proposedP.length > 0 && can(a, 'commercial.pipeline.modifier') && (
          <section className="crm-sugg">
            <strong>{proposedP.length} prospect{proposedP.length > 1 ? 's' : ''} proposé{proposedP.length > 1 ? 's' : ''} par les IA à valider</strong>
            {proposedP.map((p) => (
              <article key={p.id}><span className="crm-title">{p.name}</span> <span className="muted">{[p.platform, p.contact_name].filter(Boolean).join(' · ')}</span>
                {p.note && <p style={{ margin: '6px 0 0' }}>{p.note}</p>}
                {p.profile_url && <p style={{ margin: '4px 0 0' }}><a href={p.profile_url} target="_blank" rel="noopener noreferrer">Voir le profil</a></p>}
                <Decide id={p.id} table="prospect" /></article>))}
          </section>
        )}
        {can(a, 'commercial.prospection.modifier') && <ProspectForm />}
        <div className="crm-list">
          {prospects.filter((p) => p.status !== 'propose').length === 0 && <p className="a-empty a-card">Aucun prospect pour le moment.</p>}
          {prospects.filter((p) => p.status !== 'propose').map((p) => (
            <div key={p.id} className="crm-lead" style={{ padding: 12 }}>
              <div className="crm-side" style={{ justifyContent: 'space-between' }}>
                <div><span className="crm-title">{p.name}</span><div className="crm-meta"><span>{p.client_type === 'particulier' ? 'Particulier' : 'Entreprise'}</span>{p.platform && <span>{p.platform}</span>}{p.contact_name && <span>{p.contact_name}</span>}{p.origin_detail && <span>{p.origin_detail}</span>}</div></div>
                <div className="crm-side">{p.followup_on && <span className={`tk-tag ${p.followup_on <= t ? 'late' : 'en_cours'}`}>Relance {fr(p.followup_on)}</span>}<span className={`tk-tag ${tone(p.status)}`}>{PROSPECT_STATUS[p.status]}</span></div>
              </div>
              {p.note && <p style={{ margin: '8px 0 0' }}>{p.note}</p>}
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

      {vue === 'commercial' && (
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
