import Link from 'next/link'
import { requirePerm } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { loadMembers } from '@/lib/teamdata'
import MemberRow from './MemberRow'

export default async function Members() {
  await requirePerm('taches_equipe')
  const db = (await sessionClient())!
  const { all } = await loadMembers(db)
  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="a-head"><div><h1 className="h2">Équipe et postes</h1>
        <p>Chaque personne reçoit les tâches de son poste. Le poste vient de son profil (DG, Technicien, DevOps, Développeur web, Développeur mobile, Commercial) ; vous pouvez le corriger ici. Le numéro WhatsApp sert aux relances automatiques.</p></div>
        <Link className="btn" href="/admin/parametres/utilisateurs">Inviter une personne</Link></div>
      <div className="a-card scroll"><table className="table"><tbody>
        {all.map((m) => <MemberRow key={m.user_id} m={m} />)}
        {all.length === 0 && <tr><td className="a-empty">Aucun membre.</td></tr>}
      </tbody></table></div>
      <p className="muted">Pour inviter un nouveau membre : Paramètres &gt; Utilisateurs, choisissez le profil correspondant à son poste. Il reçoit un lien pour choisir son mot de passe, puis se connecte sur <strong>/equipe</strong> avec son e-mail.</p>
    </div>
  )
}
