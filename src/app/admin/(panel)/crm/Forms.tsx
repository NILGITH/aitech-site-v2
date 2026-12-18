'use client'
import { useActionState } from 'react'
import { saveCompetitor, saveLead, saveProspect } from '@/app/commercial-actions'
import { CLIENT_TYPES, LEAD_KINDS, LEAD_STATUS, type Lead } from '@/lib/commercial'
import type { FormState } from '@/app/actions'

const init: FormState = { ok: false, message: '' }
const Msg = ({ s }: { s: FormState }) => (s.message ? <p role="status" className={`notice${s.ok ? '' : ' err'}`}>{s.message}</p> : null)

export function LeadForm({ lead, label }: { lead?: Lead; label: string }) {
  const [s, action, pending] = useActionState(saveLead, init)
  return (
    <details className="a-card a-add">
      <summary className="a-row"><span className="a-add-ico" aria-hidden="true">{lead ? '✎' : '+'}</span><span className="a-row-main"><strong>{label}</strong></span></summary>
      <form action={action} className="tk-form" style={{ border: 0 }}>
        {lead && <input type="hidden" name="id" value={lead.id} />}
        <div className="field"><label>Intitulé</label><input name="name" required maxLength={300} defaultValue={lead?.name} placeholder="Ex. Appel d’offres, entreprise, événement" /></div>
        <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
          <div className="field"><label>Type de client</label><select name="client_type" defaultValue={lead?.client_type ?? 'entreprise'}>{Object.entries(CLIENT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div className="field"><label>Nature</label><select name="kind" defaultValue={lead?.kind ?? 'entreprise'}>{Object.entries(LEAD_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div className="field"><label>Statut</label><select name="status" defaultValue={lead?.status ?? 'a_contacter'}>{Object.entries(LEAD_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div className="field"><label>Date limite</label><input name="deadline" type="date" defaultValue={lead?.deadline ?? ''} /></div>
          <div className="field"><label>Prochaine relance</label><input name="followup_on" type="date" defaultValue={lead?.followup_on ?? ''} /></div>
        </div>
        <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
          <div className="field"><label>Contact</label><input name="contact_name" defaultValue={lead?.contact_name ?? ''} /></div>
          <div className="field"><label>E-mail</label><input name="contact_email" type="email" defaultValue={lead?.contact_email ?? ''} /></div>
          <div className="field"><label>Téléphone</label><input name="contact_phone" defaultValue={lead?.contact_phone ?? ''} /></div>
        </div>
        <div className="field"><label>Lien de l’avis ou de la source</label><input name="source_url" type="url" defaultValue={lead?.source_url ?? ''} /></div>
        <div className="field"><label>Note</label><textarea name="note" rows={2} maxLength={2000} defaultValue={lead?.note ?? ''} /></div>
        <Msg s={s} />
        <button className="btn" type="submit" disabled={pending} style={{ alignSelf: 'flex-start' }}>{pending ? 'Enregistrement…' : 'Enregistrer'}</button>
      </form>
    </details>
  )
}

export function ProspectForm() {
  const [s, action, pending] = useActionState(saveProspect, init)
  return (
    <details className="a-card a-add">
      <summary className="a-row"><span className="a-add-ico" aria-hidden="true">+</span><span className="a-row-main"><strong>Ajouter un prospect réseaux sociaux</strong></span></summary>
      <form action={action} className="tk-form" style={{ border: 0 }}>
        <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
          <div className="field"><label>Nom</label><input name="name" required maxLength={200} /></div>
          <div className="field"><label>Type de client</label><select name="client_type" defaultValue="entreprise"><option value="entreprise">Entreprise</option><option value="particulier">Particulier</option></select></div>
          <div className="field"><label>Réseau</label><input name="platform" placeholder="LinkedIn, Facebook…" /></div>
          <div className="field"><label>Contact</label><input name="contact_name" /></div>
          <div className="field"><label>Prochaine relance</label><input name="followup_on" type="date" /></div>
        </div>
        <div className="field"><label>Lien du profil</label><input name="profile_url" type="url" /></div>
        <div className="field"><label>Note</label><textarea name="note" rows={2} maxLength={1000} /></div>
        <Msg s={s} />
        <button className="btn" type="submit" disabled={pending} style={{ alignSelf: 'flex-start' }}>{pending ? 'Ajout…' : 'Ajouter'}</button>
      </form>
    </details>
  )
}

export function CompetitorForm() {
  const [s, action, pending] = useActionState(saveCompetitor, init)
  return (
    <details className="a-card a-add">
      <summary className="a-row"><span className="a-add-ico" aria-hidden="true">+</span><span className="a-row-main"><strong>Ajouter ou mettre à jour un concurrent</strong></span></summary>
      <form action={action} className="tk-form" style={{ border: 0 }}>
        <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
          <div className="field"><label>Nom (le même nom met à jour la fiche)</label><input name="name" required maxLength={200} /></div>
          <div className="field"><label>Rôle sur le marché</label><input name="role" /></div>
          <div className="field"><label>Date du signal</label><input name="signal_on" type="date" /></div>
        </div>
        <div className="field"><label>Résumé</label><textarea name="summary" rows={2} maxLength={1000} /></div>
        <div className="field"><label>Menace pour AITECH</label><textarea name="threat" rows={2} maxLength={600} /></div>
        <div className="field"><label>Signal récent</label><textarea name="signal" rows={2} maxLength={600} /></div>
        <Msg s={s} />
        <button className="btn" type="submit" disabled={pending} style={{ alignSelf: 'flex-start' }}>{pending ? 'Enregistrement…' : 'Enregistrer'}</button>
      </form>
    </details>
  )
}
