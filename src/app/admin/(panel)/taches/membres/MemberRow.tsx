'use client'
import { useActionState } from 'react'
import { saveMember } from '@/app/tasks-actions'
import type { FormState } from '@/app/actions'
import { POSTES } from '@/lib/tasks'

const init: FormState = { ok: false, message: '' }
export type M = { user_id: string; full_name: string | null; email: string | null; phone: string | null; own: string | null; poste: string | null; role: string | null; active: boolean }

export default function MemberRow({ m }: { m: M }) {
  const [state, action, pending] = useActionState(saveMember, init)
  return (
    <tr>
      <td colSpan={5}>
        <form action={action} className="row" style={{ gap: 10 }}>
          <input type="hidden" name="user_id" value={m.user_id} />
          <div className="field" style={{ minWidth: 190 }}><label htmlFor={`n-${m.user_id}`}>Nom</label><input id={`n-${m.user_id}`} name="full_name" defaultValue={m.full_name ?? ''} /></div>
          <div className="field" style={{ minWidth: 200 }}><label>E-mail</label><span style={{ padding: '9px 0' }}>{m.email}{!m.active && <span className="tk-tag late" style={{ marginLeft: 6 }}>Suspendu</span>}</span></div>
          <div className="field" style={{ minWidth: 230 }}><label htmlFor={`p-${m.user_id}`}>Poste (tâches)</label>
            <select id={`p-${m.user_id}`} name="poste" defaultValue={m.own ?? ''}>
              <option value="">{m.poste ? `Selon le profil : ${POSTES[m.poste as keyof typeof POSTES]}` : `Aucun (profil ${m.role ?? '—'})`}</option>
              {Object.entries(POSTES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></div>
          <div className="field" style={{ minWidth: 170 }}><label htmlFor={`t-${m.user_id}`}>WhatsApp (relances)</label><input id={`t-${m.user_id}`} name="phone" defaultValue={m.phone ?? ''} placeholder="+225 07 …" inputMode="tel" /></div>
          <button className="btn small" type="submit" disabled={pending}>{pending ? '…' : 'Enregistrer'}</button>
          {state.message && <span role="status" className={state.ok ? 'muted' : 'errtxt'}>{state.message}</span>}
        </form>
      </td>
    </tr>
  )
}
