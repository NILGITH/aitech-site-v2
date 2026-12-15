import Link from 'next/link'
import { sessionClient } from '@/lib/supabase'
import { FREQ, KINDS, PRIORITIES, STATUS, STATUS_TONE, getKinds } from '@/lib/infra'
import { requireInfra, type Tech } from '@/lib/infra-admin'
import { deleteRecurrence, runRecurrence, saveRecurrence, toggleRecurrence } from '@/app/infra-options-actions'
import { today } from '@/lib/tasks'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Suivi récurrent' }

type Rec = { id: string; client_id: string | null; option_id: string | null; suboption_id: string | null; kind: string; title: string; description: string | null; priority: string; frequency: string; next_due: string; assigned_to: string | null; active: boolean; last_run: string | null }
type Tk = { id: string; number: string; status: string; recurrence_id: string; period: string | null; created_at: string; archived_at: string | null }
const fr = (d: string | null) => (d ? d.split('-').reverse().join('/') : '—')
const diff = (d: string, t: string) => Math.round((new Date(`${d}T12:00:00Z`).getTime() - new Date(`${t}T12:00:00Z`).getTime()) / 86400000)

export default async function Suivi({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; opt?: string; sub?: string; client?: string }> }) {
  await getKinds()
  const { admin } = await requireInfra()
  const { ok, err, opt, sub, client } = await searchParams
  const db = (await sessionClient())!
  const t0 = today()
  const [{ data: r }, { data: tk }, { data: o }, { data: s }, { data: c }, { data: techs }] = await Promise.all([
    db.from('infra_recurrences').select('*').order('next_due'),
    db.from('infra_tickets').select('id, number, status, recurrence_id, period, created_at, archived_at').not('recurrence_id', 'is', null).order('created_at', { ascending: false }).limit(1000),
    db.from('infra_options').select('id, kind, label').order('position'),
    db.from('infra_suboptions').select('id, option_id, label').order('position'),
    db.from('infra_clients').select('id, name').eq('active', true).order('name'),
    db.rpc('infra_techs'),
  ])
  const recs = (r ?? []) as Rec[], tickets = (tk ?? []) as Tk[]
  const opts = (o ?? []) as { id: string; kind: string; label: string }[], subs = (s ?? []) as { id: string; option_id: string; label: string }[]
  const clients = (c ?? []) as { id: string; name: string }[]
  const tl = (techs ?? []) as Tech[]
  const cname = new Map(clients.map((x) => [x.id, x.name])), tname = new Map(tl.map((x) => [x.user_id, x.full_name]))
  const oname = new Map(opts.map((x) => [x.id, x.label])), sname = new Map(subs.map((x) => [x.id, x.label]))
  const targets = opts.flatMap((x) => [{ v: x.id, l: `${KINDS[x.kind]} › ${x.label}` }, ...subs.filter((y) => y.option_id === x.id).map((y) => ({ v: `${x.id}|${y.id}`, l: `${KINDS[x.kind]} › ${x.label} › ${y.label}` }))])
  const pre = opt ? (sub ? `${opt}|${sub}` : opt) : ''
  const last = (id: string) => tickets.filter((x) => x.recurrence_id === id)
  const state = (x: Rec) => {
    const l = last(x.id)[0]
    if (!l) return { tone: 'info', text: 'Pas encore lancé' }
    if (['resolu', 'cloture'].includes(l.status)) return { tone: 'ok', text: 'À jour' }
    return diff(t0, l.created_at.slice(0, 10)) > 7 ? { tone: 'warn', text: 'En retard' } : { tone: 'info', text: 'En cours' }
  }
  const active = recs.filter((x) => x.active)
  const late = active.filter((x) => state(x).tone === 'warn').length
  const soon = active.filter((x) => diff(x.next_due, t0) <= 7).length
  const done = tickets.filter((x) => ['resolu', 'cloture'].includes(x.status)).length

  const form = (x?: Rec) => (
    <form action={saveRecurrence} className="g-form" style={{ marginTop: 12 }}>
      {x && <input type="hidden" name="id" value={x.id} />}
      <label className="wide">Intitulé de l’intervention *<input name="title" required maxLength={160} defaultValue={x?.title ?? ''} placeholder="Ex. Contrôle des caméras et test d’enregistrement" /></label>
      <label>Client<select name="client_id" defaultValue={x?.client_id ?? client ?? ''}><option value="">Interne / tous (sans client)</option>{clients.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></label>
      <label>Option / sous-option<select name="target" defaultValue={x ? (x.suboption_id ? `${x.option_id}|${x.suboption_id}` : x.option_id ?? '') : pre}><option value="">— Aucune —</option>{targets.map((k) => <option key={k.v} value={k.v}>{k.l}</option>)}</select></label>
      <label>Fréquence *<select name="frequency" defaultValue={x?.frequency ?? 'mensuel'}>{Object.entries(FREQ).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label>{x ? 'Prochaine échéance' : 'Première échéance'} *<input type="date" name="next_due" required defaultValue={x?.next_due ?? t0} /></label>
      <label>Urgence<select name="priority" defaultValue={x?.priority ?? 'normale'}>{Object.entries(PRIORITIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label>Technicien<select name="assigned_to" defaultValue={x?.assigned_to ?? ''}><option value="">Équipe maintenance (automatique)</option>{tl.map((k) => <option key={k.user_id} value={k.user_id}>{k.full_name}</option>)}</select></label>
      <label className="wide">Consignes / points à vérifier<textarea name="description" rows={2} maxLength={1000} defaultValue={x?.description ?? ''} /></label>
      {x && <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><input type="checkbox" name="active" defaultChecked={x.active} style={{ width: 'auto', minHeight: 0 }} /> Actif</label>}
      <button className="btn small" type="submit">{x ? 'Enregistrer' : 'Créer le suivi'}</button>
    </form>
  )

  return (
    <div className="stack">
      <div className="a-head"><div><h1 className="h2">Suivi récurrent</h1><p>Les interventions périodiques (sauvegardes, contrôles, mises à jour…) créent leur ticket automatiquement à chaque échéance, confié à un technicien ou à l’équipe maintenance, avec une tâche dans son agenda.</p></div>
        <Link href="/admin/infogerance/options" className="btn small">Options et sous-options</Link></div>
      {ok && <p className="g-ok" role="status">{ok}</p>}
      {err && <p className="g-err" role="alert">{err}</p>}
      <div className="g-kpis">
        <div className="g-kpi"><span>Suivis actifs</span><b>{active.length}</b></div>
        <div className="g-kpi"><span>Échéances sous 7 jours</span><b>{soon}</b></div>
        <div className="g-kpi warn"><span>En retard</span><b>{late}</b></div>
        <div className="g-kpi good"><span>Interventions réalisées</span><b>{done}</b></div>
      </div>
      {admin && (
        <details id="nouveau" className="a-card a-add" open={!!opt}>
          <summary className="a-row"><span className="a-add-ico" aria-hidden="true">+</span><span className="a-row-main"><strong>Nouveau suivi récurrent</strong></span></summary>
          <div style={{ padding: '0 16px 16px' }}>{form()}</div>
        </details>
      )}
      {recs.length === 0 ? <p className="a-empty a-card">Aucun suivi pour le moment. Créez-en un, par exemple « Contrôle mensuel de la sauvegarde » pour un client.</p> : (
        <div className="stack" style={{ gap: 10 }}>
          {recs.map((x) => {
            const st = state(x), hist = last(x.id).slice(0, 6), d = diff(x.next_due, t0)
            return (
              <details key={x.id} className="a-card" style={{ padding: '12px 16px', opacity: x.active ? 1 : .6 }}>
                <summary style={{ cursor: 'pointer', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <strong>{x.title}</strong>
                  <span className={`tk-tag ${st.tone === 'warn' ? 'late' : ''}`}>{x.active ? st.text : 'En pause'}</span>
                  <span className="muted">{FREQ[x.frequency]} · prochaine : {fr(x.next_due)}{x.active && d >= 0 ? ` (dans ${d} j)` : ''}</span>
                </summary>
                <p className="muted" style={{ margin: '8px 0' }}>
                  {x.client_id ? cname.get(x.client_id) ?? 'Client' : 'Interne'}
                  {x.option_id ? ` · ${oname.get(x.option_id) ?? ''}${x.suboption_id ? ` › ${sname.get(x.suboption_id) ?? ''}` : ''}` : ''}
                  {` · ${x.assigned_to ? tname.get(x.assigned_to) ?? 'Technicien' : 'Équipe maintenance'} · urgence ${PRIORITIES[x.priority].toLowerCase()}`}
                </p>
                {x.description && <p style={{ whiteSpace: 'pre-wrap', margin: '0 0 8px' }}>{x.description}</p>}
                <strong>Historique</strong>
                {hist.length === 0 ? <p className="muted">Aucune intervention générée.</p> : (
                  <ul className="stack" style={{ gap: 4, listStyle: 'none', padding: 0, margin: '6px 0' }}>
                    {hist.map((h) => <li key={h.id} className="row" style={{ gap: 10 }}><Link href={`/admin/infogerance/${h.id}`}>{h.number}</Link><span className="muted">échéance {fr(h.period)}</span><span className={`pill ${STATUS_TONE[h.status]}`}>{STATUS[h.status]}</span></li>)}
                  </ul>
                )}
                {admin && (
                  <>
                    <div className="row" style={{ gap: 14, margin: '8px 0', flexWrap: 'wrap' }}>
                      <form action={runRecurrence}><input type="hidden" name="id" value={x.id} /><button className="btn small" type="submit">Lancer l’échéance maintenant</button></form>
                      <form action={toggleRecurrence}><input type="hidden" name="id" value={x.id} /><input type="hidden" name="on" value={x.active ? '0' : '1'} /><button className="linkbtn" type="submit">{x.active ? 'Mettre en pause' : 'Réactiver'}</button></form>
                      <form action={deleteRecurrence}><input type="hidden" name="id" value={x.id} /><button className="linkbtn danger" type="submit">Supprimer</button></form>
                    </div>
                    {form(x)}
                  </>
                )}
              </details>
            )
          })}
        </div>
      )}
    </div>
  )
}
