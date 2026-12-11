import { requirePerm } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { loadMembers } from '@/lib/teamdata'
import { cancelMemberInvite } from '@/app/tasks-actions'
import { postesLabel, shortDate } from '@/lib/tasks'
import MemberRow from './MemberRow'
import ResendInvite from './ResendInvite'
import InviteMember from './InviteMember'

export default async function Members() {
  await requirePerm('taches_equipe')
  const db = (await sessionClient())!
  const { all } = await loadMembers(db)
  const { data: inv } = await db.from('staff_invites').select('id, email, full_name, poste, postes, phone, created_at, expires_at').is('accepted_at', null).order('created_at', { ascending: false })
  const now = new Date().toISOString()
  const pending = (inv ?? []) as { id: string; email: string; full_name: string | null; poste: string | null; postes: string[] | null; created_at: string; expires_at: string }[]
  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="a-head"><div><h1 className="h2">Équipe et postes</h1>
        <p>Chaque personne reçoit les tâches de ses postes. Le poste vient de son profil ; une personne peut cumuler plusieurs postes et recevoir leurs tâches ensemble. Le numéro WhatsApp sert aux relances automatiques.</p></div>
        </div>
      <InviteMember />
      {pending.length > 0 && (
        <section className="tk-sec"><h2 className="h3">Invitations en attente ({pending.length})</h2>
          <div className="a-card scroll"><table className="table"><thead><tr><th>Personne</th><th>Poste</th><th>Envoyée le</th><th>État</th><th></th></tr></thead><tbody>
            {pending.map((i) => (
              <tr key={i.id}><td><strong>{i.full_name || i.email}</strong>{i.full_name && <><br /><span className="muted">{i.email}</span></>}</td>
                <td>{postesLabel(i.postes?.length ? i.postes : i.poste ? [i.poste] : []) || '—'}</td><td className="tk-nowrap">{shortDate(i.created_at.slice(0, 10))}</td>
                <td>{i.expires_at < now ? <span className="tk-tag late">Expirée</span> : <span className="tk-tag en_cours">En attente</span>}</td>
                <td className="row" style={{ gap: 8 }}><ResendInvite id={i.id} /><form action={cancelMemberInvite}><input type="hidden" name="id" value={i.id} /><button className="linkbtn" type="submit">{i.expires_at < now ? 'Supprimer' : 'Annuler'}</button></form></td></tr>
            ))}
          </tbody></table></div>
          <p className="muted">« Renvoyer » crée un nouveau lien valable 7 jours et l’envoie par e-mail (et par WhatsApp si un numéro est connu).</p>
        </section>
      )}
      <h2 className="h3" style={{ margin: 0 }}>Membres</h2>
      <div className="a-card scroll"><table className="table"><tbody>
        {all.map((m) => <MemberRow key={m.user_id} m={m} />)}
        {all.length === 0 && <tr><td className="a-empty">Aucun membre.</td></tr>}
      </tbody></table></div>
    </div>
  )
}
