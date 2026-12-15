import Link from 'next/link'
import { sessionClient } from '@/lib/supabase'
import { getKinds, KINDS, PRIORITIES } from '@/lib/infra'
import { requireInfra } from '@/lib/infra-admin'
import { deleteKind, deleteOption, deleteSub, saveKind, saveOption, saveSub } from '@/app/infra-options-actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Options d’assistance' }

type Opt = { id: string; kind: string; label: string; description: string | null; hint: string | null; position: number; active: boolean }
type Sub = { id: string; option_id: string; label: string; description: string | null; hint: string | null; priority: string; position: number; active: boolean }

export default async function Options({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { admin } = await requireInfra()
  const { ok, err } = await searchParams
  const kinds = await getKinds()
  const ICONS: [string, string][] = [['assistance', 'Aide'], ['maintenance', 'Outils'], ['incident', 'Alerte'], ['information', 'Information'], ['videosurveillance', 'Caméra']]
  const db = (await sessionClient())!
  const [{ data: o }, { data: s }, { data: r }] = await Promise.all([
    db.from('infra_options').select('*').order('position').order('label'),
    db.from('infra_suboptions').select('*').order('position').order('label'),
    db.from('infra_recurrences').select('option_id, suboption_id, active'),
  ])
  const opts = (o ?? []) as Opt[], subs = (s ?? []) as Sub[]
  const rec = (r ?? []) as { option_id: string | null; suboption_id: string | null; active: boolean }[]
  const nRec = (oid: string, sid?: string) => rec.filter((x) => x.active && (sid ? x.suboption_id === sid : x.option_id === oid)).length
  return (
    <div className="stack">
      <div className="a-head"><div><h1 className="h2">Options et sous-options</h1><p>Ce que vos clients voient quand ils déposent une demande : le type, le besoin, puis la précision. Chaque option peut aussi servir de base à un suivi récurrent.</p></div>
        <Link href="/admin/infogerance/suivi" className="btn small">Suivi récurrent</Link></div>
      {ok && <p className="g-ok" role="status">{ok}</p>}
      {err && <p className="g-err" role="alert">{err}</p>}
      {!admin && <p className="notice">Consultation seule : la gestion est réservée au responsable infogérance.</p>}
      {admin && (
        <details id="types" className="a-card a-add">
          <summary className="a-row"><span className="a-add-ico" aria-hidden="true">+</span><span className="a-row-main"><strong>Types de demande</strong><small className="muted"> — ajouter, renommer ou masquer les grandes familles ({kinds.length})</small></span></summary>
          <div style={{ padding: '0 16px 16px' }} className="stack">
            {kinds.map((k) => (
              <details key={k.slug} className="a-card" style={{ padding: '8px 14px' }}>
                <summary style={{ cursor: 'pointer' }}><strong>{k.label}</strong> {!k.active && <span className="tk-tag late">Masqué</span>} {k.builtin && <span className="muted">· d’origine</span>}</summary>
                <form action={saveKind} className="g-form" style={{ marginTop: 10 }}>
                  <input type="hidden" name="slug" value={k.slug} />
                  <label>Nom affiché au client<input name="label" defaultValue={k.label} required maxLength={80} /></label>
                  <label>Courte description<input name="hint" defaultValue={k.hint ?? ''} maxLength={200} /></label>
                  <label>Icône<select name="icon" defaultValue={k.icon}>{ICONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                  <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><input type="checkbox" name="active" defaultChecked={k.active} style={{ width: 'auto', minHeight: 0 }} /> Visible pour les clients</label>
                  <button className="btn small" type="submit">Enregistrer</button>
                </form>
                {!k.builtin && <form action={deleteKind}><input type="hidden" name="slug" value={k.slug} /><button className="linkbtn danger" type="submit">Supprimer ce type</button></form>}
              </details>
            ))}
            <form action={saveKind} className="g-form">
              <label>Nouveau type *<input name="label" required maxLength={80} placeholder="Ex. Téléphonie, Sécurité informatique" /></label>
              <label>Courte description<input name="hint" maxLength={200} placeholder="Ce que le client y trouve" /></label>
              <label>Icône<select name="icon" defaultValue="assistance">{ICONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
              <button className="btn small" type="submit">Ajouter le type</button>
            </form>
          </div>
        </details>
      )}
      {admin && (
        <details id="nouvelle" className="a-card a-add">
          <summary className="a-row"><span className="a-add-ico" aria-hidden="true">+</span><span className="a-row-main"><strong>Ajouter une option</strong><small className="muted"> — avec ses sous-options si vous le souhaitez</small></span></summary>
          <form action={saveOption} className="g-form" style={{ padding: '0 16px 16px' }}>
            <input type="hidden" name="active" value="on" />
            <label>Type de demande *<select name="kind" required defaultValue="assistance">{kinds.map((k) => <option key={k.slug} value={k.slug}>{k.label}</option>)}</select></label>
            <label>Libellé affiché au client *<input name="label" required maxLength={120} placeholder="Ex. Imprimantes et scanners" /></label>
            <label>Description<input name="description" maxLength={300} /></label>
            <label>Aide à la saisie<input name="hint" maxLength={300} /></label>
            <label>Ordre<input name="position" type="number" defaultValue={opts.length + 1} /></label>
            <label className="wide">Sous-options (une par ligne, facultatif)<textarea name="subs" rows={4} placeholder={'Imprimante ne répond plus\nBourrage papier\nInstallation d’une nouvelle imprimante'} /></label>
            <button className="btn small" type="submit">Ajouter l’option</button>
          </form>
        </details>
      )}
      {kinds.map((kd) => {
        const kind = kd.slug, label = kd.label
        const list = opts.filter((x) => x.kind === kind)
        return (
          <section key={kind} className="a-card" style={{ padding: 16 }}>
            <h2 className="h3" style={{ margin: 0 }}>{label} <span className="muted" style={{ fontSize: 13, fontWeight: 500 }}>· {kd.hint}</span>{!kd.active && <span className="tk-tag late" style={{ marginLeft: 8 }}>Type masqué</span>}</h2>
            {list.length === 0 && <p className="muted">Aucune option : le client décrit sa demande librement.</p>}
            <div className="stack" style={{ gap: 8, marginTop: 10 }}>
              {list.map((x) => {
                const children = subs.filter((y) => y.option_id === x.id)
                return (
                  <details key={x.id} className="a-card" style={{ padding: '10px 14px' }}>
                    <summary style={{ cursor: 'pointer', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                      <strong>{x.label}</strong>
                      <span className="muted">{children.length} sous-option{children.length > 1 ? 's' : ''}</span>
                      {!x.active && <span className="tk-tag late">Masquée</span>}
                      {nRec(x.id) > 0 && <span className="tk-tag">↻ {nRec(x.id)} suivi{nRec(x.id) > 1 ? 's' : ''}</span>}
                    </summary>
                    {admin && (
                      <form action={saveOption} className="g-form" style={{ marginTop: 12 }}>
                        <input type="hidden" name="id" value={x.id} />
                        <label>Type<select name="kind" defaultValue={x.kind}>{kinds.map((k) => <option key={k.slug} value={k.slug}>{k.label}</option>)}</select></label>
                        <label>Libellé affiché au client<input name="label" defaultValue={x.label} required maxLength={120} /></label>
                        <label>Description<input name="description" defaultValue={x.description ?? ''} maxLength={300} /></label>
                        <label>Aide à la saisie<input name="hint" defaultValue={x.hint ?? ''} maxLength={300} /></label>
                        <label>Ordre<input name="position" type="number" defaultValue={x.position} /></label>
                        <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><input type="checkbox" name="active" defaultChecked={x.active} style={{ width: 'auto', minHeight: 0 }} /> Visible pour les clients</label>
                        <button className="btn small" type="submit">Enregistrer</button>
                      </form>
                    )}
                    <div className="stack" style={{ gap: 6, marginTop: 12 }}>
                      {children.map((y) => (
                        <details key={y.id} style={{ borderTop: '1px solid var(--a-line)', paddingTop: 8 }}>
                          <summary style={{ cursor: 'pointer', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                            <span>{y.label}</span><span className="muted">urgence {PRIORITIES[y.priority].toLowerCase()}</span>
                            {!y.active && <span className="tk-tag late">Masquée</span>}
                            {nRec(x.id, y.id) > 0 && <span className="tk-tag">↻ {nRec(x.id, y.id)}</span>}
                          </summary>
                          {admin && (
                            <>
                              <form action={saveSub} className="g-form" style={{ marginTop: 10 }}>
                                <input type="hidden" name="id" value={y.id} />
                                <label>Option parente<select name="option_id" defaultValue={y.option_id}>{opts.map((p) => <option key={p.id} value={p.id}>{KINDS[p.kind]} › {p.label}</option>)}</select></label>
                                <label>Libellé<input name="label" defaultValue={y.label} required maxLength={120} /></label>
                                <label>Description<input name="description" defaultValue={y.description ?? ''} maxLength={300} /></label>
                                <label>Aide à la saisie<input name="hint" defaultValue={y.hint ?? ''} maxLength={300} /></label>
                                <label>Urgence proposée<select name="priority" defaultValue={y.priority}>{Object.entries(PRIORITIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                                <label>Ordre<input name="position" type="number" defaultValue={y.position} /></label>
                                <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><input type="checkbox" name="active" defaultChecked={y.active} style={{ width: 'auto', minHeight: 0 }} /> Visible</label>
                                <button className="btn small" type="submit">Enregistrer</button>
                              </form>
                              <div className="row" style={{ gap: 14, marginTop: 6 }}>
                                <Link className="linkbtn" href={`/admin/infogerance/suivi?opt=${x.id}&sub=${y.id}#nouveau`}>↻ Créer un suivi récurrent</Link>
                                <form action={deleteSub}><input type="hidden" name="id" value={y.id} /><button className="linkbtn danger" type="submit">Supprimer</button></form>
                              </div>
                            </>
                          )}
                        </details>
                      ))}
                    </div>
                    {admin && (
                      <>
                        <details style={{ marginTop: 10 }}>
                          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>+ Ajouter une sous-option</summary>
                          <form action={saveSub} className="g-form" style={{ marginTop: 10 }}>
                            <input type="hidden" name="option_id" value={x.id} />
                            <label>Libellé *<input name="label" required maxLength={120} /></label>
                            <label>Description<input name="description" maxLength={300} /></label>
                            <label>Aide à la saisie<input name="hint" maxLength={300} /></label>
                            <label>Urgence proposée<select name="priority" defaultValue="normale">{Object.entries(PRIORITIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                            <label>Ordre<input name="position" type="number" defaultValue={children.length + 1} /></label>
                            <input type="hidden" name="active" value="on" />
                            <button className="btn small" type="submit">Ajouter</button>
                          </form>
                        </details>
                        <div className="row" style={{ gap: 14, marginTop: 8 }}>
                          <Link className="linkbtn" href={`/admin/infogerance/suivi?opt=${x.id}#nouveau`}>↻ Créer un suivi récurrent</Link>
                          <form action={deleteOption}><input type="hidden" name="id" value={x.id} /><button className="linkbtn danger" type="submit">Supprimer l’option et ses sous-options</button></form>
                        </div>
                      </>
                    )}
                  </details>
                )
              })}
            </div>
            {admin && (
              <details className="a-card a-add" style={{ marginTop: 10 }}>
                <summary className="a-row"><span className="a-add-ico" aria-hidden="true">+</span><span className="a-row-main"><strong>Ajouter une option « {label} »</strong></span></summary>
                <form action={saveOption} className="g-form" style={{ padding: '0 16px 16px' }}>
                  <input type="hidden" name="kind" value={kind} />
                  <input type="hidden" name="active" value="on" />
                  <label>Libellé affiché au client *<input name="label" required maxLength={120} /></label>
                  <label>Description<input name="description" maxLength={300} /></label>
                  <label>Aide à la saisie<input name="hint" maxLength={300} /></label>
                  <label>Ordre<input name="position" type="number" defaultValue={list.length + 1} /></label>
                  <label className="wide">Sous-options (une par ligne, facultatif)<textarea name="subs" rows={3} /></label>
                  <button className="btn small" type="submit">Ajouter</button>
                </form>
              </details>
            )}
          </section>
        )
      })}
    </div>
  )
}
