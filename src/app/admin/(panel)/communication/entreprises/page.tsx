import { requirePerm, can, getAccess } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { saveSocialAccount } from '@/app/communication-actions'
import { addAccount } from '@/app/tasks-actions'

export const metadata = { title: 'Entreprises et réseaux' }

type Acc = { id: string; name: string; own: boolean; networks: string[] | null; contact: string | null; note: string | null; active: boolean }

export default async function Entreprises({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requirePerm('communication.entreprises')
  const a = (await getAccess())!
  const sp = await searchParams
  const db = (await sessionClient())!
  const { data } = await db.from('social_accounts').select('id, name, own, networks, contact, note, active').order('own', { ascending: false }).order('name')
  const accounts = (data ?? []) as Acc[]
  const edit = can(a, 'communication.entreprises.modifier')
  return (
    <div className="stack" style={{ gap: 22 }}>
      <div className="a-head"><div><h1 className="h2">Entreprises et réseaux</h1><p>Les pages suivies et leurs réseaux. Une entreprise désactivée n’apparaît plus dans les listes, ses publications sont conservées.</p></div></div>
      {sp.ok && <p className="a-card" role="status" style={{ padding: 12 }}>{sp.ok}</p>}
      {sp.err && <p className="a-card" role="alert" style={{ padding: 12, borderColor: '#f87171' }}>{sp.err}</p>}
      {accounts.map((x) => (
        <details key={x.id} className="a-card" style={{ padding: 14 }}>
          <summary><strong>{x.name}</strong>{x.own ? ' (AITECH)' : ''}{!x.active && ' — désactivée'} <span className="muted">{(x.networks ?? []).join(', ')}</span></summary>
          {edit ? (
            <form action={saveSocialAccount} className="tk-form" style={{ marginTop: 10 }}>
              <input type="hidden" name="id" value={x.id} />
              <div className="two">
                <div className="field"><label htmlFor={`n-${x.id}`}>Nom</label><input id={`n-${x.id}`} name="name" defaultValue={x.name} required /></div>
                <div className="field"><label htmlFor={`r-${x.id}`}>Réseaux (séparés par des virgules)</label><input id={`r-${x.id}`} name="networks" defaultValue={(x.networks ?? []).join(', ')} /></div>
              </div>
              <div className="two">
                <div className="field"><label htmlFor={`c-${x.id}`}>Contact</label><input id={`c-${x.id}`} name="contact" defaultValue={x.contact ?? ''} /></div>
                <div className="field"><label htmlFor={`o-${x.id}`}>Note</label><input id={`o-${x.id}`} name="note" defaultValue={x.note ?? ''} /></div>
              </div>
              <label><input type="checkbox" name="active" defaultChecked={x.active} /> Entreprise active</label>
              <button className="btn small" type="submit" style={{ alignSelf: 'flex-start' }}>Enregistrer</button>
            </form>
          ) : <p className="muted">{x.contact ?? ''} {x.note ?? ''}</p>}
        </details>
      ))}
      {edit && (
        <section className="tk-sec">
          <h2 className="h3">Ajouter une entreprise</h2>
          <form action={addAccount} className="tk-form">
            <div className="two">
              <div className="field"><label htmlFor="ac-n">Nom *</label><input id="ac-n" name="name" required /></div>
              <div className="field"><label htmlFor="ac-r">Réseaux (séparés par des virgules)</label><input id="ac-r" name="networks" placeholder="Facebook, LinkedIn" /></div>
            </div>
            <div className="field"><label htmlFor="ac-c">Contact</label><input id="ac-c" name="contact" /></div>
            <button className="btn" type="submit" style={{ alignSelf: 'flex-start' }}>Ajouter</button>
          </form>
        </section>
      )}
    </div>
  )
}
