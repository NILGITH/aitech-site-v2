import Link from 'next/link'
import { redirect } from 'next/navigation'
import { can, getAccess } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { createLetter } from '@/app/letters-actions'
import { LETTER_KIND, LETTER_STATUS, type Letter } from '@/lib/letters'
import { day } from '@/lib/adminList'

export default async function LettersList({ base, searchParams }: { base: string; searchParams: Promise<{ erreur?: string; vue?: string }> }) {
  const a = await getAccess()
  if (!a) redirect('/admin/login')
  if (!(can(a, 'courriers') || can(a, 'courriers_valider'))) redirect('/admin?refus=courriers')
  const { erreur, vue = 'tous' } = await searchParams
  const db = (await sessionClient())!
  const { data } = await db.from('letters').select('id, number, kind, client_name, recipient_name, subject, status, created_at, sent_at').order('created_at', { ascending: false }).limit(300)
  const rows = (data ?? []) as Pick<Letter, 'id' | 'number' | 'kind' | 'client_name' | 'recipient_name' | 'subject' | 'status' | 'created_at' | 'sent_at'>[]
  const pending = rows.filter((r) => r.status === 'a_valider').length
  const TABS: [string, string, (r: (typeof rows)[number]) => boolean][] = [
    ['tous', 'Tous', () => true],
    ['attente', 'Validation en attente', (r) => r.status === 'a_valider'],
    ['valides', 'Validés et envoyés', (r) => r.status === 'valide' || r.status === 'envoye'],
    ['brouillons', 'Brouillons et refusés', (r) => r.status === 'brouillon' || r.status === 'refuse'],
  ]
  const tab = TABS.find((t) => t[0] === vue) ?? TABS[0]
  const shown = rows.filter(tab[2])
  return (
    <div className="stack">
      <div className="a-head"><div><h1 className="h2">Courriers</h1><p>Rédigez avec l’assistant IA, faites valider par le DG, puis le courrier part en PDF signé et cachété, avec les membres choisis en copie.</p></div></div>
      {pending > 0 && can(a, 'courriers_valider') && <p className="notice" role="status"><strong>{pending}</strong> courrier{pending > 1 ? 's' : ''} attend{pending > 1 ? 'ent' : ''} votre validation. <Link href={`${base}?vue=attente`}>Voir la liste</Link></p>}
      {erreur && <p className="notice err" role="alert">Le courrier n’a pas pu être créé. Réessayez.</p>}
      <details className="a-card" style={{ padding: 16 }}>
        <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Nouveau courrier</summary>
        <form action={createLetter} className="g-form" style={{ marginTop: 12 }}>
          <input type="hidden" name="base" value={base} />
          <label className="wide">Partir d’un courrier existant (modèle)
            <select name="model_id" defaultValue="">
              <option value="">Courrier vierge</option>
              {rows.map((r) => <option key={r.id} value={r.id}>{r.number} · {r.client_name}{r.subject ? ` · ${r.subject.slice(0, 60)}` : ''}</option>)}
            </select>
            <span className="a-sub">L’objet, le texte, l’en-tête et les copies sont repris ; indiquez le nouveau destinataire et modifiez ensuite.</span>
          </label>
          <label>Entreprise ou client<input name="client_name" required maxLength={160} /></label>
          <label>Destinataire (nom)<input name="recipient_name" maxLength={120} /></label>
          <label>E-mail du destinataire<input name="email" type="email" /></label>
          <label className="wide">Objet<input name="subject" maxLength={200} /></label>
          <button className="btn small" type="submit">Créer et rédiger</button>
        </form>
      </details>
      <nav className="tk-tabs" aria-label="Vues des courriers">
        {TABS.map(([k, l, f]) => <Link key={k} href={`${base}?vue=${k}`} aria-current={tab[0] === k ? 'page' : undefined}>{l} ({rows.filter(f).length})</Link>)}
      </nav>
      <div className="a-card"><div className="scroll"><table className="a-table">
        <thead><tr><th>Référence</th><th>Client</th><th>Objet</th><th>Statut</th><th>Date</th></tr></thead>
        <tbody>{shown.map((r) => (
          <tr key={r.id}>
            <td className="nowrap"><Link href={`${base}/${r.id}`}><strong>{r.number}</strong></Link><span className="a-sub">{LETTER_KIND[r.kind]}</span></td>
            <td>{r.client_name}{r.recipient_name ? <span className="a-sub">{r.recipient_name}</span> : null}</td>
            <td>{r.subject || '—'}</td>
            <td><span className={`tk-tag${r.status === 'a_valider' ? ' late' : r.status === 'refuse' ? ' bloque' : ''}`}>{LETTER_STATUS[r.status]}</span></td>
            <td className="nowrap">{day(r.sent_at ?? r.created_at)}</td>
          </tr>
        ))}</tbody>
      </table>{shown.length === 0 && <p className="a-empty">{rows.length === 0 ? 'Aucun courrier pour le moment.' : 'Aucun courrier dans cette vue.'}</p>}</div></div>
    </div>
  )
}
