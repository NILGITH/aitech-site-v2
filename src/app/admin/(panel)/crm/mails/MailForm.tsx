'use client'
import { useActionState } from 'react'
import { deleteMail, saveMail, sendMail } from '@/app/commercial-actions'
import type { FormState } from '@/app/actions'

const init: FormState = { ok: false, message: '' }
export type MailRow = { id?: string; lead_id?: string | null; to_name: string | null; to_email: string | null; cc_emails: string[]; subject: string; body: string; status?: string; error?: string | null; sent_at?: string | null }
type Member = { email: string; name: string }

export default function MailForm({ mail, members, canSend, info, signature }: { mail?: MailRow; members: Member[]; canSend: boolean; info?: string; signature?: string | null }) {
  const [saveState, save, saving] = useActionState(saveMail, init)
  const [sendState, send, sending] = useActionState(sendMail, init)
  const cc = mail?.cc_emails ?? []
  const listed = new Set(members.map((m) => m.email))
  const extra = cc.filter((e) => !listed.has(e)).join(', ')
  const sent = mail?.status === 'envoye'
  const s = sendState.message ? sendState : saveState
  return (
    <div className="crm-editor">
      <div className="crm-editor-head">
        <div><strong>{mail?.id ? 'E-mail de prospection' : 'Nouveau mail'}</strong>{info && <div className="muted" style={{ fontSize: 12.5 }}>{info}</div>}</div>
        <span className={`tk-tag ${sent ? 'fait' : mail?.status === 'echec' ? 'late' : 'en_cours'}`}>{sent ? 'Envoyé' : mail?.status === 'echec' ? 'Non parti' : 'Brouillon'}</span>
      </div>
      <form action={save}>
        {mail?.id && <input type="hidden" name="id" value={mail.id} />}
        {mail?.lead_id && <input type="hidden" name="lead_id" value={mail.lead_id} />}
        <div className="two">
          <div className="field"><label>Destinataire (nom)</label><input name="to_name" defaultValue={mail?.to_name ?? ''} disabled={sent} /></div>
          <div className="field"><label>Adresse e-mail</label><input name="to_email" type="email" defaultValue={mail?.to_email ?? ''} disabled={sent} /></div>
        </div>
        <div className="field"><label>Objet</label><input name="subject" required defaultValue={mail?.subject ?? ''} disabled={sent} maxLength={200} /></div>
        <div className="field"><label>Message</label><textarea name="body" rows={12} defaultValue={mail?.body ?? ''} disabled={sent} maxLength={12000} /></div>
        {signature && (
          <div className="field"><label>Signature ajoutée automatiquement à la fin</label>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={signature} alt="Signature des e-mails" style={{ maxWidth: 320, maxHeight: 140, height: 'auto', border: '1px dashed var(--a-line)', borderRadius: 8, padding: 6, background: '#fff' }} /></div>
        )}
        <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 8 }} disabled={sent}>
          <legend className="muted" style={{ padding: 0, marginBottom: 6 }}>Collègues en copie</legend>
          <div className="crm-checks">
            {members.map((m) => <label key={m.email}><input type="checkbox" name="cc" value={m.email} defaultChecked={cc.includes(m.email)} />{m.name}</label>)}
          </div>
          <div className="field"><label>Autres adresses en copie (séparées par une virgule)</label><input name="cc_extra" defaultValue={extra} /></div>
        </fieldset>
        {mail?.error && !sent && <p className="notice err">{mail.error}</p>}
        {s.message && <p role="status" className={`notice${s.ok ? '' : ' err'}`}>{s.message}</p>}
        {!sent && (
          <div className="crm-editor-foot">
            {mail?.id && canSend && <button className="btn" type="submit" formAction={send} disabled={sending}>{sending ? 'Envoi…' : 'Envoyer maintenant'}</button>}
            <button className="btn small" type="submit" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer le brouillon'}</button>
            {mail?.id && <button className="btn small dark" type="submit" formAction={deleteMail} formNoValidate style={{ marginLeft: 'auto' }}>Supprimer</button>}
          </div>
        )}
        {sent && mail?.sent_at && <p className="muted" style={{ margin: 0 }}>Envoyé le {new Date(mail.sent_at).toLocaleString('fr-FR', { timeZone: 'Africa/Abidjan' })}.</p>}
      </form>
    </div>
  )
}
