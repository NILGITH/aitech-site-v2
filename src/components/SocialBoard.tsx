import { can, getAccess } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { loadMembers } from '@/lib/teamdata'
import { addAccount, addPost, importCalendar, savePost } from '@/app/tasks-actions'
import { deleteSocialPost } from '@/app/communication-actions'
import PwField from '@/components/admin/PwField'
import { longDate, today } from '@/lib/tasks'

const STATUS: Record<string, string> = { planifie: 'Planifiée', redaction: 'En rédaction', a_valider: 'À valider', valide: 'Validée', publie: 'Publiée', annule: 'Annulée' }
type Account = { id: string; name: string; own: boolean }
type Post = { id: string; account_id: string; day: string; post_time: string | null; networks: string | null; network: string; pillar: string | null; format: string | null; theme: string | null; hook: string | null; copy: string | null; cta: string | null; visual_brief: string | null; hashtags: string | null; kpi: string | null; owner: string | null; status: string; post_url: string | null; reach: number | null; engagement: number | null; note: string | null }

export type SocialSp = { compte?: string; mois?: string; statut?: string; ok?: string; err?: string }

/** Publications et suivi des réseaux sociaux : partagé entre l'espace équipe et le module Communication. */
export default async function SocialBoard({ sp, base, admin = false }: { sp: SocialSp; base: string; admin?: boolean }) {
  const a = (await getAccess())!
  const db = (await sessionClient())!
  const boss = can(a, 'taches_equipe') || can(a, 'communication.entreprises.modifier')
  const canDelete = can(a, 'communication.publications.supprimer')
  const [{ data: acc }, { data: ps }, { members }] = await Promise.all([
    db.from('social_accounts').select('id, name, own').eq('active', true).order('own', { ascending: false }).order('name'),
    db.from('social_posts').select('*').order('day').order('post_time'),
    loadMembers(db),
  ])
  const accounts = (acc ?? []) as Account[]
  const all = (ps ?? []) as Post[]
  const name = new Map(accounts.map((x) => [x.id, x.name]))
  const months = Array.from(new Set(all.map((p) => p.day.slice(0, 7)))).sort()
  const mois = sp.mois && months.includes(sp.mois) ? sp.mois : months.includes(today().slice(0, 7)) ? today().slice(0, 7) : months[0]
  const shown = all.filter((p) => (!sp.compte || p.account_id === sp.compte) && (!mois || p.day.startsWith(mois)) && (!sp.statut || p.status === sp.statut))
  const t = today()
  const forMonth = all.filter((p) => !mois || p.day.startsWith(mois))
  const summary = accounts.map((x) => {
    const l = forMonth.filter((p) => p.account_id === x.id && p.status !== 'annule')
    const done = l.filter((p) => p.status === 'publie').length
    const late = l.filter((p) => p.status !== 'publie' && p.day < t).length
    return { x, total: l.length, done, late }
  }).filter((s) => s.total > 0)
  const q = (o: Record<string, string | undefined>) => { const u = new URLSearchParams(); const m = { compte: sp.compte, mois: sp.mois, statut: sp.statut, ...o }; for (const [k, v] of Object.entries(m)) if (v) u.set(k, v); const s = u.toString(); return `${base}${s ? `?${s}` : ''}` }
  const monthLabel = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  return (
    <div className="stack" style={{ gap: 22 }}>
      {sp.ok && <p className="a-note ok" role="status">{sp.ok}</p>}
      {sp.err && <p className="a-note err" role="alert">{sp.err}</p>}
      <div className="a-head"><div>{admin ? <h1 className="h2">Publications</h1> : <h1 className="h2">Réseaux sociaux : calendrier et suivi</h1>}
        <p>Publications d’AITECH CI, de HR Talents Partners et des entreprises suivies en prestation. Chaque publication passe de « Planifiée » à « Publiée » ; renseignez le lien et les résultats une fois en ligne.</p></div></div>

      {all.length === 0 && (
        <div className="a-card" style={{ padding: 16 }}>
          <p>Aucune publication n’est encore enregistrée.</p>
          {boss ? <form action={importCalendar}><button className="btn" type="submit">Importer le calendrier éditorial T1 2027 (97 publications)</button></form> : <p className="muted">La direction doit d’abord importer le calendrier.</p>}
        </div>
      )}
      {all.length > 0 && boss && all.length < 97 && <form action={importCalendar}><button className="btn small" type="submit">Compléter avec le calendrier T1 2027</button></form>}

      {summary.length > 0 && (
        <div className="tk-grid">{summary.map((s) => { const p = Math.round((s.done / s.total) * 100); return (
          <div key={s.x.id} className="a-card" style={{ padding: 14 }}><strong>{s.x.name}</strong>
            <p className="muted" style={{ margin: '4px 0' }}>{mois && monthLabel(mois)}</p>
            <p style={{ margin: 0 }}>{s.done} / {s.total} publiées ({p} %){s.late > 0 && <span className="tk-tag late" style={{ marginLeft: 6 }}>{s.late} en retard</span>}</p>
          </div>) })}</div>
      )}

      <nav className="tk-tabs" aria-label="Filtres">
        <a href={q({ compte: undefined })} aria-current={!sp.compte ? 'page' : undefined}>Toutes les pages</a>
        {accounts.map((x) => <a key={x.id} href={q({ compte: x.id })} aria-current={sp.compte === x.id ? 'page' : undefined}>{x.name}</a>)}
      </nav>
      <nav className="tk-tabs" aria-label="Mois">
        {months.map((m) => <a key={m} href={q({ mois: m })} aria-current={m === mois ? 'page' : undefined} style={{ textTransform: 'capitalize' }}>{monthLabel(m)}</a>)}
      </nav>
      <nav className="tk-tabs" aria-label="Statut">
        <a href={q({ statut: undefined })} aria-current={!sp.statut ? 'page' : undefined}>Tous les statuts</a>
        {Object.entries(STATUS).map(([k, v]) => <a key={k} href={q({ statut: k })} aria-current={sp.statut === k ? 'page' : undefined}>{v}</a>)}
      </nav>

      <div className="stack" style={{ gap: 10 }}>
        {shown.length === 0 && <p className="a-empty a-card">Aucune publication pour ce filtre.</p>}
        {shown.map((p) => (
          <details key={p.id} className="a-card" style={{ padding: 12 }} open={p.day === t}>
            <summary style={{ cursor: 'pointer' }}>
              <strong style={{ textTransform: 'capitalize' }}>{longDate(p.day)}</strong> {p.post_time && `· ${p.post_time}`} · {name.get(p.account_id)} · <span className={`tk-tag ${p.status === 'publie' ? 'fait' : p.day < t && p.status !== 'annule' ? 'late' : 'en_cours'}`}>{p.day < t && !['publie', 'annule'].includes(p.status) ? 'En retard' : STATUS[p.status]}</span>
              <br /><span>{p.theme}</span> <span className="muted">· {p.format}{p.pillar ? ` · ${p.pillar}` : ''}</span>
            </summary>
            <div className="stack" style={{ gap: 8, marginTop: 10 }}>
              <p className="muted" style={{ margin: 0 }}>Réseaux : {p.networks ?? p.network}</p>
              {p.hook && <p style={{ margin: 0 }}><strong>Accroche :</strong> {p.hook}</p>}
              {p.copy && <p style={{ margin: 0 }}><strong>Contenu :</strong> {p.copy}</p>}
              {p.cta && <p style={{ margin: 0 }}><strong>Appel à l’action :</strong> {p.cta}</p>}
              {p.visual_brief && <p style={{ margin: 0 }}><strong>Brief visuel :</strong> {p.visual_brief}</p>}
              {p.hashtags && <p style={{ margin: 0 }}><strong>Hashtags :</strong> {p.hashtags}</p>}
              {p.kpi && <p style={{ margin: 0 }}><strong>Objectif :</strong> {p.kpi}</p>}
              <form action={savePost} className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <input type="hidden" name="id" value={p.id} />
                <div className="field"><label htmlFor={`s-${p.id}`}>Statut</label><select id={`s-${p.id}`} name="status" defaultValue={p.status}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
                <div className="field"><label htmlFor={`o-${p.id}`}>Responsable</label><select id={`o-${p.id}`} name="owner" defaultValue={p.owner ?? ''}><option value="">—</option>{members.map((m) => <option key={m.user_id} value={m.user_id}>{m.full_name || m.email}</option>)}</select></div>
                <div className="field" style={{ minWidth: 220 }}><label htmlFor={`u-${p.id}`}>Lien de la publication</label><input id={`u-${p.id}`} name="post_url" defaultValue={p.post_url ?? ''} placeholder="https://…" /></div>
                <div className="field" style={{ width: 90 }}><label htmlFor={`r-${p.id}`}>Portée</label><input id={`r-${p.id}`} name="reach" defaultValue={p.reach ?? ''} inputMode="numeric" /></div>
                <div className="field" style={{ width: 110 }}><label htmlFor={`e-${p.id}`}>Interactions</label><input id={`e-${p.id}`} name="engagement" defaultValue={p.engagement ?? ''} inputMode="numeric" /></div>
                <div className="field" style={{ minWidth: 160 }}><label htmlFor={`n-${p.id}`}>Note</label><input id={`n-${p.id}`} name="note" defaultValue={p.note ?? ''} /></div>
                <button className="btn small" type="submit">Enregistrer</button>
              </form>
              {canDelete && (
                <form action={deleteSocialPost} className="row" style={{ gap: 8, alignItems: 'flex-end' }}>
                  <input type="hidden" name="id" value={p.id} />
                  <PwField label="Mot de passe pour supprimer" />
                  <button className="btn small danger" type="submit">Supprimer</button>
                </form>
              )}
            </div>
          </details>
        ))}
      </div>

      <section className="tk-sec">
        <h2 className="h3">Ajouter une publication</h2>
        <form action={addPost} className="tk-form">
          <div className="two">
            <div className="field"><label htmlFor="ap-a">Page *</label><select id="ap-a" name="account_id" required>{accounts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
            <div className="field"><label htmlFor="ap-d">Date *</label><input id="ap-d" name="day" type="date" required defaultValue={t} /></div>
          </div>
          <div className="two">
            <div className="field"><label htmlFor="ap-n">Réseau</label><input id="ap-n" name="network" placeholder="Facebook, LinkedIn…" /></div>
            <div className="field"><label htmlFor="ap-f">Format</label><input id="ap-f" name="format" placeholder="Photo, carrousel, reel…" /></div>
          </div>
          <div className="field"><label htmlFor="ap-t">Sujet *</label><input id="ap-t" name="theme" required /></div>
          <div className="field"><label htmlFor="ap-c">Contenu</label><textarea id="ap-c" name="copy" rows={3} /></div>
          <button className="btn" type="submit" style={{ alignSelf: 'flex-start' }}>Ajouter</button>
        </form>
      </section>

      {boss && (
        <section className="tk-sec">
          <h2 className="h3">Ajouter une entreprise suivie en prestation</h2>
          <form action={addAccount} className="tk-form">
            <div className="two">
              <div className="field"><label htmlFor="ac-n">Nom de l’entreprise *</label><input id="ac-n" name="name" required /></div>
              <div className="field"><label htmlFor="ac-r">Réseaux (séparés par des virgules)</label><input id="ac-r" name="networks" placeholder="Facebook, LinkedIn" /></div>
            </div>
            <div className="field"><label htmlFor="ac-c">Contact</label><input id="ac-c" name="contact" /></div>
            <button className="btn" type="submit" style={{ alignSelf: 'flex-start' }}>Ajouter l’entreprise</button>
          </form>
        </section>
      )}
    </div>
  )
}
