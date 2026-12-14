'use client'
import { useActionState } from 'react'
import { saveMember } from '@/app/tasks-actions'
import type { FormState } from '@/app/actions'
import { POSTES } from '@/lib/tasks'
import SendLink from '@/components/admin/SendLink'

const init: FormState = { ok: false, message: '' }
export type M = { user_id: string; full_name: string | null; email: string | null; phone: string | null; own: string[]; poste: string | null; role: string | null; active: boolean }

const ini = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join('') || '?'

export default function MemberRow({ m }: { m: M }) {
  const [state, action, pending] = useActionState(saveMember, init)
  const postes = m.own.length ? m.own : m.poste ? [m.poste] : []
  const label = m.full_name || m.email || 'Membre'
  return (
    <details className="mb-card">
      <summary>
        <span className="ent-logo sm" aria-hidden="true">{ini(label)}</span>
        <span className="mb-id"><strong>{label}</strong><small>{m.email}</small><small>{m.phone ? `WhatsApp ${m.phone}` : 'WhatsApp non renseigné'}</small></span>
        <span className="mb-tags">
          {!m.active && <span className="tk-tag late">Suspendu</span>}
          {postes.length ? postes.map((k) => <span key={k} className="tk-tag en_cours">{POSTES[k as keyof typeof POSTES] ?? k}</span>) : <span className="tk-tag">Poste à définir{m.role ? ` · profil ${m.role}` : ''}</span>}
        </span>
        <span className="mb-edit">Modifier</span>
      </summary>
      <form action={action} className="mb-form">
        <input type="hidden" name="user_id" value={m.user_id} />
        <div className="two">
          <div className="field"><label htmlFor={`n-${m.user_id}`}>Nom</label><input id={`n-${m.user_id}`} name="full_name" defaultValue={m.full_name ?? ''} /></div>
          <div className="field"><label htmlFor={`t-${m.user_id}`}>WhatsApp (relances)</label><input id={`t-${m.user_id}`} name="phone" defaultValue={m.phone ?? ''} placeholder="+225 07 …" inputMode="tel" /></div>
        </div>
        <fieldset className="field" style={{ border: 0, padding: 0 }}><legend style={{ fontWeight: 600 }}>Postes (cumulables){m.own.length === 0 && ` · profil ${m.role ?? '—'}`}</legend>
          <div className="mb-postes">
            {Object.entries(POSTES).map(([k, v]) => <label key={k}><input type="checkbox" name="postes" value={k} defaultChecked={m.own.includes(k) || (m.own.length === 0 && m.poste === k)} />{v}</label>)}
          </div></fieldset>
        <div className="row" style={{ gap: 10, alignItems: 'center' }}>
          <button className="btn small" type="submit" disabled={pending}>{pending ? '…' : 'Enregistrer'}</button>
          <a className="btn small ghost" href="/admin/rh">Fiche RH complète</a>
          {state.message && <span role="status" className={state.ok ? 'muted' : 'errtxt'}>{state.message}</span>}
        </div>
      </form>
      <div className="mb-form" style={{ paddingTop: 12, marginTop: -4 }}>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>Accès : envoie par e-mail un lien pour se connecter et choisir un nouveau mot de passe.</p>
        <SendLink userId={m.user_id} />
      </div>
    </details>
  )
}
