'use client'
import { useActionState } from 'react'
import { deleteMail, saveMail, sendMail } from '@/app/commercial-actions'
import type { FormState } from '@/app/actions'

const init: FormState = { ok: false, message: '' }
export type MailRow = { id?: string; lead_id?: string | null; to_name: string | null; to_email: string | null; cc_emails: string[]; subject: string; body: string; status?: string; error?: string | null; sent_at?: string | null }
type Member = { email: string; name: string }

export default function MailForm({ mail, members, canSend, open }: { mail?: MailRow; members: Member[]; canSend: boolean; open?: boolean }) {
  const [saveState, save, saving] = useActionState(saveMail, init)
  const [sendState, send, sending] = useActionState(sendMail, init)
  const cc = mail?.cc_emails ?? []
  const listed = new Set(members.map((m) => m.email))
  const extra = cc.filter((e) => !listed.has(e)).join(', ')
  const sent = mail?.status === 'envoye'
  const s = sendState.message ? sendState : saveState
  return (
    <details className="a-card" style={{ padding: 12 }} open={open}>
      <summary style={{ cursor: 'pointer' }}>
        <strong>{mail?.subject || 'Nouveau mail'}</strong> <span className="muted">· {mail?.to_email || 'sans destinataire'}</span>{' '}
        <span className={`tk-tag ${sent ? 'fait' : mail?.status === 'echec' ? 'late' : 'en_cours'}`}>{sent ? 'Envoyé' : mail?.status === 'echec' ? 'Non parti' : 'Brouillon'}</span>
      </summary>
      <form className="tk-form" style={{ border: 0 }} action={save}>
        {mail?.id && <input type="hidden" name="id" value={mail.id} />}
        {mail?.lead_id && <input type="hidden" name="lead_id" value={mail.lead_id} />}
        <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
          <div className="field"><label>Destinataire (nom)</label><input name="to_name" defaultValue={mail?.to_name ?? ''} disabled={sent} /></div>
          <div className="field"><label>Adresse e-mail</label><input name="to_email" type="email" defaultValue={mail?.to_email ?? ''} disabled={sent} /></div>
        </div>
        <div className="field"><label>Objet</label><input name="subject" required defaultValue={mail?.subject ?? ''} disabled={sent} maxLength={200} /></div>
        <div className="field"><label>Message</label><textarea name="body" rows={10} defaultValue={mail?.body ?? ''} disabled={sent} maxLength={12000} /></div>
        <fieldset style={{ border: 0, padding: 0 }} disabled={sent}>
          <legend className="muted">Collègues en copie</legend>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px' }}>
            {members.map((m) => <label key={m.email} style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" name="cc" value={m.email} defaultChecked={cc.includes(m.email)} style={{ width: 'auto', minHeight: 0 }} />{m.name}</label>)}
          </div>
          <div className="field"><label>Autres adresses en copie (séparées par une virgule)</label><input name="cc_extra" defaultValue={extra} /></div>
        </fieldset>
        {mail?.error && !sent && <p className="notice err">{mail.error}</p>}
        {s.message && <p role="status" className={`notice${s.ok ? '' : ' err'}`}>{s.message}</p>}
        {!sent && (
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button className="btn small" type="submit" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer le brouillon'}</button>
            {mail?.id && canSend && <button className="btn" type="submit" formAction={send} disabled={sending}>{sending ? 'Envoi…' : 'Envoyer maintenant'}</button>}
            {mail?.id && <button className="btn small dark" type="submit" formAction={deleteMail} formNoValidate>Supprimer</button>}
          </div>
        )}
        {sent && mail?.sent_at && <p className="muted">Envoyé le {new Date(mail.sent_at).toLocaleString('fr-FR', { timeZone: 'Africa/Abidjan' })}.</p>}
      </form>
    </details>
  )
}
