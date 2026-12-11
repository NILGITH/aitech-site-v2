'use client'
import { useActionState } from 'react'
import { saveMember } from '@/app/tasks-actions'
import type { FormState } from '@/app/actions'
import { POSTES } from '@/lib/tasks'

const init: FormState = { ok: false, message: '' }
export type M = { user_id: string; full_name: string | null; email: string | null; phone: string | null; own: string[]; poste: string | null; role: string | null; active: boolean }

export default function MemberRow({ m }: { m: M }) {
  const [state, action, pending] = useActionState(saveMember, init)
  return (
    <tr>
      <td colSpan={5}>
        <form action={action} className="row" style={{ gap: 10 }}>
          <input type="hidden" name="user_id" value={m.user_id} />
          <div className="field" style={{ minWidth: 190 }}><label htmlFor={`n-${m.user_id}`}>Nom</label><input id={`n-${m.user_id}`} name="full_name" defaultValue={m.full_name ?? ''} /></div>
          <div className="field" style={{ minWidth: 200 }}><label>E-mail</label><span style={{ padding: '9px 0' }}>{m.email}{!m.active && <span className="tk-tag late" style={{ marginLeft: 6 }}>Suspendu</span>}</span></div>
          <fieldset className="field" style={{ minWidth: 300, border: 0, padding: 0 }}><legend style={{ fontWeight: 600 }}>Postes (cumulables){m.own.length === 0 && ` · profil ${m.role ?? '—'}`}</legend>
            <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
              {Object.entries(POSTES).map(([k, v]) => <label key={k} style={{ display: 'flex', gap: 5, alignItems: 'center', fontSize: 13, marginRight: 8 }}><input type="checkbox" name="postes" value={k} defaultChecked={m.own.includes(k) || (m.own.length === 0 && m.poste === k)} />{v}</label>)}
            </div></fieldset>
          <div className="field" style={{ minWidth: 170 }}><label htmlFor={`t-${m.user_id}`}>WhatsApp (relances)</label><input id={`t-${m.user_id}`} name="phone" defaultValue={m.phone ?? ''} placeholder="+225 07 …" inputMode="tel" /></div>
          <button className="btn small" type="submit" disabled={pending}>{pending ? '…' : 'Enregistrer'}</button>
          {state.message && <span role="status" className={state.ok ? 'muted' : 'errtxt'}>{state.message}</span>}
        </form>
      </td>
    </tr>
  )
}
