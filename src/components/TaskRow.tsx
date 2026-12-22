import { letterFromTask } from '@/app/letters-actions'
import { deleteMyTask, rescheduleTask, setTaskStatus } from '@/app/tasks-actions'
import ActForm from '@/components/ActForm'
import AiDetailButton from '@/components/AiDetailButton'
import AiStepsButton from '@/components/AiStepsButton'
import StepList from '@/components/StepList'
import TransferButton from '@/components/TransferButton'
import { shortDate, STATUS, type Task } from '@/lib/tasks'

/** Une tâche : case à cocher (Fait / à refaire) et détail repliable (comment faire, preuve, commentaire, état). */
export default function TaskRow({ t, late = false, today, canLetter = false }: { t: Task; late?: boolean; today: string; canLetter?: boolean }) {
  const done = t.status === 'fait'
  return (
    <li className={`tk-task ${t.status}`}>
      <ActForm action={setTaskStatus} message={done ? 'Remise à faire' : 'Tâche terminée'}>
        <input type="hidden" name="id" value={t.id} />
        <input type="hidden" name="status" value={done ? 'a_faire' : 'fait'} />
        <input type="hidden" name="proof" value={t.proof ?? ''} />
        <input type="hidden" name="comment" value={t.comment ?? ''} />
        <button className="tk-check" type="submit" aria-label={done ? `Remettre « ${t.title} » à faire` : `Marquer « ${t.title} » comme faite`}>{done ? '✓' : ''}</button>
      </ActForm>
      <div>
        <details>
          <summary>
            {t.time_slot && <span className="tk-slot">{t.time_slot}</span>}
            <strong>{t.title}</strong>
            {t.steps && t.steps.length > 0 && <span className="tk-tag">{t.steps.filter((x) => x.done).length}/{t.steps.length} sous-tâches</span>}
            {t.ticket_id && <span className={`tk-tag prio-${t.priority ?? 'normale'}`}>Ticket · priorité {({ basse: 'basse', normale: 'normale', haute: 'haute', urgente: 'urgente' } as Record<string, string>)[t.priority ?? 'normale']}</span>}
            {t.transfer_by && <span className="tk-tag dg" title={t.transfer_note ?? undefined}>Transférée par {t.transfer_by}</span>}
            {t.source === 'dg' && !t.ticket_id && !t.transfer_by && <span className="tk-tag dg">Confiée par la direction</span>}
            {t.source === 'manuelle' && <span className="tk-tag">Ajoutée par moi</span>}
            {late && <span className="tk-tag late">En retard · {shortDate(t.due && t.due < today ? t.due : t.day)}</span>}
            {t.status !== 'a_faire' && t.status !== 'fait' && <span className={`tk-tag ${t.status}`}>{STATUS[t.status]}</span>}
            {t.optional && <span className="tk-tag">Facultatif</span>}
          </summary>
          {t.detail && <p className="tk-how" style={{ whiteSpace: 'pre-wrap' }}>{t.detail}</p>}
          {t.ticket_id && <p><a className="go-ticket" href={`/admin/infogerance/${t.ticket_id}`}>Ouvrir le ticket et répondre au client</a></p>}
          {t.steps && t.steps.length > 0 && <StepList steps={t.steps} />}
          {canLetter && !done && t.ref_type && ['facture_echeance', 'facture_relance', 'devis_relance'].includes(t.ref_type) && (
            <form action={letterFromTask}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="base" value="/equipe/courriers" /><button className="btn small" type="submit">{t.ref_type === 'facture_echeance' ? 'Rédiger le courrier de rappel avant échéance' : 'Rédiger le courrier de relance'}</button></form>
          )}
          {canLetter && !done && t.ref_type === 'mail' && (
            <form action={letterFromTask}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="base" value="/equipe/courriers" /><button className="btn small" type="submit">Rédiger la réponse à ce mail (courrier)</button></form>
          )}
          {!done && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{(!t.steps || t.steps.length === 0) && <AiStepsButton id={t.id} />}<AiDetailButton id={t.id} /></div>}
          <div className="tk-meta">
            {t.deliverable && <span><strong>Livrable :</strong> {t.deliverable}</span>}
            {t.tool && <span><strong>Outil :</strong> {t.tool}</span>}
            {t.due && t.source === 'dg' && <span><strong>Échéance :</strong> {shortDate(t.due)}</span>}
            {t.done_at && <span><strong>Terminée :</strong> {new Date(t.done_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Abidjan' })}</span>}
          </div>
          <ActForm action={setTaskStatus} className="tk-act" messages={{ fait: 'Tâche terminée', en_cours: 'Marquée « En cours »', bloque: 'Marquée « Bloquée »', a_faire: 'Remise à faire' }}>
            <input type="hidden" name="id" value={t.id} />
            <div className="field"><label htmlFor={`p-${t.id}`}>Preuve (lien, nom du fichier, numéro de ticket)</label><input id={`p-${t.id}`} name="proof" defaultValue={t.proof ?? ''} maxLength={1000} /></div>
            <div className="field"><label htmlFor={`c-${t.id}`}>Commentaire</label><input id={`c-${t.id}`} name="comment" defaultValue={t.comment ?? ''} maxLength={1000} /></div>
            <button name="status" value="fait" className="go" type="submit">Fait</button>
            <button name="status" value="en_cours" type="submit">En cours</button>
            <button name="status" value="bloque" className="stop" type="submit">Bloquée</button>
            <button name="status" value="a_faire" type="submit">À faire</button>
          </ActForm>
          {!done && t.freq !== 'quotidien' && (
            <ActForm action={rescheduleTask} className="tk-act" message="Tâche replanifiée au {date}">
              <input type="hidden" name="id" value={t.id} />
              <div className="field"><label htmlFor={`d-${t.id}`}>Jour de réalisation</label><input id={`d-${t.id}`} name="day" type="date" required min={today} defaultValue={t.day >= today ? t.day : today} /></div>
              <div className="field"><label htmlFor={`e-${t.id}`}>Échéance</label><input id={`e-${t.id}`} name="due" type="date" min={today} defaultValue={t.due ?? ''} /></div>
              <button type="submit">Replanifier</button>
            </ActForm>
          )}
          {t.source === 'manuelle' && (
            <ActForm action={deleteMyTask} message="Tâche supprimée"><input type="hidden" name="id" value={t.id} /><button className="linkbtn danger" type="submit">Supprimer cette tâche</button></ActForm>
          )}
        </details>
      </div>
      {!done && !t.ticket_id && <TransferButton id={t.id} title={t.title} />}
    </li>
  )
}
