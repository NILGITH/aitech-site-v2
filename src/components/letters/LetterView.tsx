import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { can, getAccess } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { approveLetter, deleteLetter, duplicateLetter, refuseLetter } from '@/app/letters-actions'
import { editable, LETTER_STATUS, type Letter } from '@/lib/letters'
import LetterEditor from '@/components/letters/LetterEditor'

const OK: Record<string, string> = { demande: 'Demande de validation envoyée au DG.', envoye: 'Courrier validé, signé, cachété et envoyé au client.', echec: 'Courrier validé, mais l’e-mail n’a pas pu partir (canal e-mail désactivé ou adresse refusée). Vous pouvez relancer l’envoi.', refuse: 'Courrier refusé : l’auteur voit votre motif.' }
const ERR: Record<string, string> = { pj: 'Une pièce jointe est introuvable : retirez-la puis ajoutez-la de nouveau.', pjtaille: 'Les pièces jointes dépassent 20 Mo au total : retirez-en ou réduisez-les.', incomplet: 'Renseignez l’e-mail du destinataire, l’objet et le texte, puis enregistrez.', motif: 'Indiquez le motif du refus.', copie: 'La copie n’a pas pu être créée. Réessayez.' }

export default async function LetterView({ base, params, searchParams }: { base: string; params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string; ctx?: string }> }) {
  const a = await getAccess()
  if (!a) redirect('/admin/login')
  if (!(can(a, 'courriers') || can(a, 'courriers_valider'))) redirect('/admin?refus=courriers')
  const [{ id }, { ok, err, ctx }] = await Promise.all([params, searchParams])
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound()
  const db = (await sessionClient())!
  const [{ data }, { data: mem }] = await Promise.all([
    db.from('letters').select('*').eq('id', id).maybeSingle(),
    db.from('admins').select('user_id, full_name, email').eq('active', true).order('full_name'),
  ])
  if (!data) notFound()
  const l = data as Letter
  const members = ((mem ?? []) as { user_id: string; full_name: string | null; email: string | null }[]).filter((m) => m.email).map((m) => ({ name: m.full_name || m.email!, email: m.email! }))
  const validator = can(a, 'courriers_valider')
  return (
    <div className="stack">
      <div className="a-head"><div><p><Link href={base}>← Courriers</Link></p><h1 className="h2">{l.number}</h1><p><span className={`tk-tag${l.status === 'a_valider' ? ' late' : l.status === 'refuse' ? ' bloque' : ''}`}>{LETTER_STATUS[l.status]}</span> {l.sent_at ? `· envoyé le ${new Date(l.sent_at).toLocaleDateString('fr-FR')}` : ''}</p></div>
        <div className="qe-bar"><a className="btn small ghost" href={`/api/courriers/${l.id}/pdf`} target="_blank" rel="noreferrer">Aperçu PDF</a></div></div>
      {ok && OK[ok] && <p className={ok === 'echec' ? 'notice err' : 'notice'} role="status">{OK[ok]}</p>}
      {err && ERR[err] && <p className="notice err" role="alert">{ERR[err]}</p>}
      {l.status === 'refuse' && l.dg_note && <p className="notice err" role="alert"><strong>Refusé par le DG :</strong> {l.dg_note}</p>}

      <LetterEditor letter={l} members={members} locked={!editable(l.status)} context={ctx ?? ''} base={base} />

      {(l.status === 'valide' || l.status === 'envoye') && (
        <div className="qe-actions">
          <form action={duplicateLetter}><input type="hidden" name="id" value={l.id} /><input type="hidden" name="base" value={base} /><button className="btn" type="submit">Modifier une copie de ce courrier</button></form>
        </div>
      )}
      {(l.status === 'brouillon' || l.status === 'refuse') && (
        <div className="qe-actions">
          <form action={deleteLetter}><input type="hidden" name="id" value={l.id} /><input type="hidden" name="base" value={base} /><button className="btn ghost" type="submit">Supprimer ce brouillon</button></form>
        </div>
      )}
      {l.status === 'a_valider' && !validator && <p className="notice" role="status">En attente de validation du DG. Vous pouvez encore corriger le texte ci-dessus : le DG verra la version enregistrée.</p>}
      {(l.status === 'a_valider' || l.status === 'valide') && validator && (
        <div className="a-card qe-card">
          <h2 className="h3">{l.status === 'valide' ? 'Relancer l’envoi' : 'Votre décision'}</h2>
          <p className="muted">À l’approbation, la signature et le cachet sont ajoutés au PDF, puis le courrier part à {l.email} avec {l.cc_emails.length ? `en copie : ${l.cc_emails.join(', ')}` : 'aucune copie'}.</p>
          <form action={approveLetter} className="g-form">
            <input type="hidden" name="id" value={l.id} /><input type="hidden" name="base" value={base} />
            {l.status === 'a_valider' && <label className="wide">Commentaire (facultatif)<input name="note" maxLength={500} /></label>}
            <button className="btn" type="submit">{l.status === 'valide' ? 'Renvoyer le courrier' : 'Valider, signer et envoyer'}</button>
          </form>
          {l.status === 'a_valider' && (
            <form action={refuseLetter} className="g-form">
              <input type="hidden" name="id" value={l.id} /><input type="hidden" name="base" value={base} />
              <label className="wide">Motif du refus<input name="note" maxLength={500} /></label>
              <button className="btn ghost" type="submit">Refuser</button>
            </form>
          )}
        </div>
      )}
    </div>
  )
}
