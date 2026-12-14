import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getAccess } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { deleteProject, linkAccounting, setProjectTasks, updateProject } from '@/app/projects-actions'
import { shortDate } from '@/lib/tasks'
import { money } from '@/lib/adminList'
import Tools from './Tools'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Projet de développement' }
type T = { id: string; title: string; day: string; due: string | null; status: string; user_id: string; who: string }
type Links = { quote: { id: string; number: string; kind: string; client_name: string; subject: string | null; status: string } | null; client: { id: string; name: string } | null; budget: number | null }
type Opts = { quotes: { id: string; number: string; kind: string; client_name: string; subject: string | null }[]; clients: { id: string; name: string }[]; invoices: { id: string; number: string; client_name: string; amount: number; project_id: string | null }[]; expenses: { id: string; spent_on: string; description: string | null; beneficiary: string | null; amount: number; project_id: string | null }[] }
type Fin = { invoices: { id: string; number: string; client_name: string; amount: number; status: string; paid: number }[]; expenses: { id: string; spent_on: string; description: string; amount: number }[] }
type Att = { id: string; title: string; day: string; status: string; who: string }
const STA: Record<string, string> = { a_faire: 'À faire', en_cours: 'En cours', fait: 'Fait', bloque: 'Bloqué' }
const ST: Record<string, string> = { planifie: 'Planifié', en_cours: 'En cours', suspendu: 'Suspendu', termine: 'Terminé' }

export default async function Projet({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { id } = await params
  const sp = await searchParams
  const a = (await getAccess())!
  const db = (await sessionClient())!
  const { data: p } = await db.from('dev_projects').select('*').eq('id', id).maybeSingle()
  if (!p) notFound()
  const staff = a.permissions.includes('*') || a.permissions.includes('taches_equipe') || (a.postes ?? []).includes('dg') || a.poste === 'dg'
  const boss = staff || p.owner === a.user_id
  const [{ data: files }, { data: tasks }, { data: people }, { data: links }, { data: fin }, { data: att }, opts] = await Promise.all([
    db.from('dev_project_files').select('id, name, kind, created_at').eq('project_id', id).order('created_at', { ascending: false }),
    db.rpc('project_tasks', { p_project: id }),
    db.rpc('project_people'),
    db.rpc('project_links', { p_project: id }),
    db.rpc('project_finance', { p_project: id }),
    db.rpc('project_attachable_tasks', { p_project: id }),
    staff ? db.rpc('project_link_options') : Promise.resolve({ data: null }),
  ])
  const list = (tasks ?? []) as T[]
  const lk = (links ?? { quote: null, client: null, budget: null }) as Links
  const o = (opts.data ?? null) as Opts | null
  const finance = fin as Fin | null
  const attachable = (att ?? []) as Att[]
  const done = list.filter((t) => t.status === 'fait').length
  const late = list.filter((t) => t.status !== 'fait' && t.due && t.due < new Date().toISOString().slice(0, 10)).length
  const invoiced = finance?.invoices.reduce((s, i) => s + Number(i.amount), 0) ?? 0
  const paid = finance?.invoices.reduce((s, i) => s + Number(i.paid), 0) ?? 0
  const spent = finance?.expenses.reduce((s, e) => s + Number(e.amount), 0) ?? 0
  const canCompta = a.permissions.includes('*') || a.permissions.includes('compta')
  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="a-head"><div><p><Link href="/equipe/projets">← Tous les projets</Link></p><h1 className="h2">{p.name}</h1>
        <p>{ST[p.status]} · {p.client ? `Client : ${p.client} · ` : ''}{p.starts ? shortDate(p.starts) : '—'} → {p.ends ? shortDate(p.ends) : '—'}</p>{p.description && <p>{p.description}</p>}
        <p style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {lk.quote && <span className="badge-q envoye">{a.permissions.includes('*') || a.permissions.includes('devis') ? <Link href={`/admin/documents/${lk.quote.id}`}>{lk.quote.kind === 'proforma' ? 'Proforma' : 'Devis'} {lk.quote.number}</Link> : <>{lk.quote.kind === 'proforma' ? 'Proforma' : 'Devis'} {lk.quote.number}</>}</span>}
          {lk.client && <span className="badge-q accepte">{a.permissions.includes('*') || a.permissions.includes('infogerance_admin') ? <Link href={`/admin/infogerance/clients/${lk.client.id}`}>Client : {lk.client.name}</Link> : <>Client : {lk.client.name}</>}</span>}
          {lk.budget != null && <span className="badge-q envoye">Budget {money(Number(lk.budget))}</span>}
        </p></div></div>
      {sp.ok && <p className="g-ok" role="status">{sp.ok}</p>}
      {sp.err && <p className="g-err" role="alert">{sp.err}</p>}
      <p><strong>{done}/{list.length}</strong> tâches faites{list.length ? ` (${Math.round((100 * done) / list.length)} %)` : ''}{late ? ` · ${late} en retard` : ''}</p>

      {boss && (
        <details className="a-card g-box"><summary>Modifier le projet</summary>
          <form action={updateProject} className="g-form" style={{ marginTop: 12 }}>
            <input type="hidden" name="id" value={p.id} />
            <label>Nom *<input name="name" required defaultValue={p.name} maxLength={120} /></label>
            <label>Client (nom affiché)<input name="client" defaultValue={p.client ?? ''} maxLength={120} /></label>
            <label>État<select name="status" defaultValue={p.status}>{Object.entries(ST).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label>Début prévu<input name="starts" type="date" defaultValue={p.starts ?? ''} /></label>
            <label>Fin prévue<input name="ends" type="date" defaultValue={p.ends ?? ''} /></label>
            <label className="wide">Description<textarea name="description" rows={3} maxLength={1500} defaultValue={p.description ?? ''} /></label>
            {o && <>
              <input type="hidden" name="links" value="1" />
              <label>Devis ou proforma lié<select name="quote_id" defaultValue={p.quote_id ?? ''}><option value="">Aucun</option>{o.quotes.map((q) => <option key={q.id} value={q.id}>{q.kind === 'proforma' ? 'Proforma' : 'Devis'} {q.number} · {q.client_name}{q.subject ? ` · ${q.subject.slice(0, 40)}` : ''}</option>)}</select></label>
              <label>Client (espace infogérance)<select name="infra_client_id" defaultValue={p.infra_client_id ?? ''}><option value="">Aucun</option>{o.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
              <label>Budget (FCFA)<input name="budget" inputMode="decimal" defaultValue={p.budget ?? ''} /></label>
            </>}
            <button className="btn small" type="submit">Enregistrer</button>
          </form>
        </details>
      )}

      <Tools projectId={id} files={files ?? []} people={(people ?? []) as { id: string; name: string; email: string }[]} boss={boss} />

      <div className="a-card">
        <form action={setProjectTasks}>
          <input type="hidden" name="id" value={id} />
          <div className="scroll"><table className="a-table"><thead><tr>{boss && <th></th>}<th>Tâche</th><th>Responsable</th><th>Début</th><th>Fin</th><th>État</th></tr></thead><tbody>
            {list.map((t) => (<tr key={t.id}>{boss && <td><input type="checkbox" name="task" value={t.id} aria-label={`Sélectionner ${t.title}`} /></td>}<td>{t.title}</td><td>{t.who}</td><td>{shortDate(t.day)}</td><td>{t.due ? shortDate(t.due) : '—'}</td><td>{STA[t.status] ?? t.status}</td></tr>))}
            {!list.length && <tr><td colSpan={6}>Aucune tâche. Importez un fichier, saisissez-les ci-dessus ou rattachez des tâches existantes ci-dessous.</td></tr>}
          </tbody></table></div>
          {boss && list.length > 0 && <div style={{ padding: 12 }}><button className="btn small ghost" name="mode" value="detach" type="submit">Détacher les tâches cochées du projet</button></div>}
        </form>
      </div>

      {attachable.length > 0 && (
        <details className="a-card g-box"><summary>Rattacher des tâches existantes à ce projet ({attachable.length} disponibles)</summary>
          <form action={setProjectTasks} style={{ marginTop: 12, display: 'grid', gap: 8 }}>
            <input type="hidden" name="id" value={id} /><input type="hidden" name="mode" value="attach" />
            <div className="scroll"><table className="a-table"><tbody>
              {attachable.map((t) => <tr key={t.id}><td><input type="checkbox" name="task" value={t.id} aria-label={`Rattacher ${t.title}`} /></td><td>{t.title}</td><td>{t.who}</td><td className="nowrap">{shortDate(t.day)}</td><td>{STA[t.status] ?? t.status}</td></tr>)}
            </tbody></table></div>
            <button className="btn small" type="submit" style={{ justifySelf: 'start' }}>Rattacher les tâches cochées</button>
          </form>
        </details>
      )}

      {finance && (
        <section className="a-card" style={{ padding: 16, display: 'grid', gap: 12 }}>
          <h2 className="h3" style={{ margin: 0 }}>Comptabilité du projet</h2>
          <div className="g-kpis">
            <div className="g-kpi"><span>Facturé</span><b>{money(invoiced)}</b></div>
            <div className="g-kpi good"><span>Encaissé</span><b>{money(paid)}</b></div>
            <div className="g-kpi"><span>Reste à encaisser</span><b>{money(Math.max(0, invoiced - paid))}</b></div>
            <div className="g-kpi"><span>Dépenses</span><b>{money(spent)}</b></div>
            <div className="g-kpi"><span>Marge (encaissé − dépenses)</span><b>{money(paid - spent)}</b></div>
            {lk.budget != null && <div className="g-kpi"><span>Budget</span><b>{money(Number(lk.budget))}</b></div>}
          </div>
          <div className="scroll"><table className="a-table"><thead><tr><th>Facture</th><th>Client</th><th className="num">Montant</th><th className="num">Encaissé</th><th></th></tr></thead><tbody>
            {finance.invoices.map((i) => <tr key={i.id}><td>{i.number}</td><td>{i.client_name}</td><td className="num">{money(Number(i.amount))}</td><td className="num">{money(Number(i.paid))}</td>
              <td>{boss && <form action={linkAccounting}><input type="hidden" name="id" value={id} /><input type="hidden" name="kind" value="invoice" /><input type="hidden" name="target" value={i.id} /><input type="hidden" name="on" value="off" /><button className="linkbtn" type="submit">Détacher</button></form>}</td></tr>)}
            {!finance.invoices.length && <tr><td colSpan={5}>Aucune facture rattachée.</td></tr>}
          </tbody></table></div>
          <div className="scroll"><table className="a-table"><thead><tr><th>Dépense</th><th>Date</th><th className="num">Montant</th><th></th></tr></thead><tbody>
            {finance.expenses.map((e) => <tr key={e.id}><td>{e.description}</td><td className="nowrap">{shortDate(e.spent_on)}</td><td className="num">{money(Number(e.amount))}</td>
              <td>{boss && <form action={linkAccounting}><input type="hidden" name="id" value={id} /><input type="hidden" name="kind" value="expense" /><input type="hidden" name="target" value={e.id} /><input type="hidden" name="on" value="off" /><button className="linkbtn" type="submit">Détacher</button></form>}</td></tr>)}
            {!finance.expenses.length && <tr><td colSpan={4}>Aucune dépense rattachée.</td></tr>}
          </tbody></table></div>
          {boss && canCompta && o && (
            <div className="g-form">
              <form action={linkAccounting} className="g-mini"><input type="hidden" name="id" value={id} /><input type="hidden" name="kind" value="invoice" />
                <select name="target" className="g-in" defaultValue="" aria-label="Facture à rattacher"><option value="" disabled>Rattacher une facture…</option>{o.invoices.filter((i) => i.project_id !== id).map((i) => <option key={i.id} value={i.id}>{i.number} · {i.client_name} · {money(Number(i.amount))}{i.project_id ? ' (déjà sur un autre projet)' : ''}</option>)}</select>
                <button className="btn small" type="submit">Rattacher</button></form>
              <form action={linkAccounting} className="g-mini"><input type="hidden" name="id" value={id} /><input type="hidden" name="kind" value="expense" />
                <select name="target" className="g-in" defaultValue="" aria-label="Dépense à rattacher"><option value="" disabled>Rattacher une dépense…</option>{o.expenses.filter((e) => e.project_id !== id).map((e) => <option key={e.id} value={e.id}>{shortDate(e.spent_on)} · {e.description || e.beneficiary || 'Dépense'} · {money(Number(e.amount))}{e.project_id ? ' (déjà sur un autre projet)' : ''}</option>)}</select>
                <button className="btn small" type="submit">Rattacher</button></form>
            </div>
          )}
        </section>
      )}

      {boss && (
        <details className="a-card g-box"><summary style={{ color: '#B42318' }}>Supprimer ce projet</summary>
          <form action={deleteProject} className="g-form" style={{ marginTop: 12 }}>
            <input type="hidden" name="id" value={p.id} />
            <p className="wide" style={{ margin: 0 }}>Le cahier des charges et les fichiers du projet sont supprimés. Les factures et dépenses liées restent dans la comptabilité (simplement détachées).</p>
            <label className="wide">Que faire des {list.length} tâche(s) du projet ?<select name="tasks" defaultValue="keep"><option value="keep">Les conserver dans les journées (détachées du projet)</option><option value="delete">Les supprimer avec le projet</option></select></label>
            <label className="g-pw">Votre mot de passe pour confirmer<input type="password" name="password" required autoComplete="current-password" /></label>
            <button className="btn small" type="submit" style={{ background: '#B42318' }}>Supprimer définitivement le projet</button>
          </form>
        </details>
      )}
    </div>
  )
}
