'use client'
import { useActionState, useEffect, useRef, useState } from 'react'
import { deleteRole, saveRole } from '@/app/staff-actions'
import { type FormState } from '@/app/actions'
import { CATALOG, compress, expand, leaves, type Module } from '@/lib/perms'

type Role = { id: string; name: string; description: string | null; permissions: string[]; is_system: boolean; poste?: string | null }
const init: FormState = { ok: false, message: '' }

function Tri({ state, onChange, disabled, label, strong }: { state: 'all' | 'some' | 'none'; onChange: () => void; disabled: boolean; label: string; strong?: boolean }) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { if (ref.current) ref.current.indeterminate = state === 'some' }, [state])
  return (
    <label className="perm-item" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <input ref={ref} type="checkbox" checked={state === 'all'} onChange={onChange} disabled={disabled} />
      {strong ? <strong>{label}</strong> : <span>{label}</span>}
    </label>
  )
}

export function RoleForm({ role, members, posteLabel }: { role?: Role; members: number; posteLabel?: string }) {
  const [state, action, pending] = useActionState(saveRole, init)
  const [dstate, dAction, dPending] = useActionState(deleteRole, init)
  const locked = !!role?.is_system
  const [sel, setSel] = useState<Set<string>>(() => expand(role?.permissions ?? []))
  const set = (ls: string[], on: boolean) => setSel((s) => { const n = new Set(s); ls.forEach((l) => (on ? n.add(l) : n.delete(l))); return n })
  const st = (ls: string[]): 'all' | 'some' | 'none' => { const c = ls.filter((l) => sel.has(l)).length; return c === 0 ? 'none' : c === ls.length ? 'all' : 'some' }
  const groups = Array.from(new Set(CATALOG.map((m) => m.group)))
  const mkey = (m: Module, mn: Module['menus'][number]) => (mn.actions.length ? mn.actions.map((a) => `${m.key}.${mn.key}.${a.key}`) : [`${m.key}.${mn.key}`])
  return (
    <fieldset className={role ? 'role' : 'role new'}>
      <legend>{role ? role.name : 'Nouveau profil'}</legend>
      <form action={action} className="stack" style={{ gap: 12 }}>
        <input type="hidden" name="id" value={role?.id ?? ''} />
        {compress(sel).map((p) => <input key={p} type="hidden" name="perm" value={p} />)}
        <div className="field"><label htmlFor={`rn-${role?.id ?? 'n'}`}>Nom</label><input id={`rn-${role?.id ?? 'n'}`} name="name" defaultValue={role?.name ?? ''} required disabled={locked} /></div>
        <div className="field"><label htmlFor={`rd-${role?.id ?? 'n'}`}>Description</label><input id={`rd-${role?.id ?? 'n'}`} name="description" defaultValue={role?.description ?? ''} disabled={locked} /></div>
        {posteLabel && <p className="muted" style={{ fontSize: 14, margin: 0 }}>Ce profil s’applique aussi automatiquement aux personnes qui ont le poste <strong>{posteLabel}</strong> : leurs droits s’additionnent.</p>}
        <div className="perm-groups" role="group" aria-label="Autorisations">
          {locked && <p className="muted">Profil protégé : accès complet à tout.</p>}
          {!locked && groups.map((g) => (
            <div key={g} className="perm-group"><h4>{g}</h4>
              {CATALOG.filter((m) => m.group === g).map((m) => {
                const ml = leaves(m)
                return (
                  <details key={m.key} open={st(ml) !== 'none'} style={{ marginBottom: 6 }}>
                    <summary style={{ cursor: 'pointer' }}>
                      <span onClick={(e) => e.stopPropagation()} style={{ display: 'inline-block' }}>
                        <Tri strong state={st(ml)} onChange={() => set(ml, st(ml) !== 'all')} disabled={locked} label={m.label} />
                      </span>
                    </summary>
                    <div style={{ paddingLeft: 22, display: 'grid', gap: 4 }}>
                      {m.risk && <em className="perm-risk">Attention : {m.risk}</em>}
                      {m.menus.length === 0 && <ul className="muted" style={{ margin: 0 }}>{m.can.map((c) => <li key={c}>{c}</li>)}</ul>}
                      {m.menus.map((mn) => {
                        const nl = mkey(m, mn)
                        return (
                          <div key={mn.key}>
                            <Tri state={st(nl)} onChange={() => set(nl, st(nl) !== 'all')} disabled={locked} label={mn.label} strong />
                            {mn.actions.length > 0 && (
                              <div style={{ paddingLeft: 24, display: 'grid', gap: 2 }}>
                                {mn.actions.map((a) => {
                                  const k = `${m.key}.${mn.key}.${a.key}`
                                  return (
                                    <label key={k} className="perm-item" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                      <input type="checkbox" checked={sel.has(k)} onChange={() => set([k], !sel.has(k))} disabled={locked} />
                                      <span>{a.label}{a.risk ? <em className="perm-risk"> · {a.risk}</em> : null}</span>
                                    </label>
                                  )
                                })}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </details>
                )
              })}
            </div>
          ))}
        </div>
        {role && <p className="muted" style={{ fontSize: 14 }}>{members} personne{members > 1 ? 's' : ''} avec ce profil{locked ? ' · profil protégé : accès complet' : ''}</p>}
        {state.message && <p role="status" className={state.ok ? 'notice' : 'notice err'}>{state.message}</p>}
        {!locked && <button className="btn small" type="submit" disabled={pending} style={{ alignSelf: 'flex-start' }}>{role ? 'Enregistrer' : 'Créer le profil'}</button>}
      </form>
      {role && !locked && (
        <form action={dAction}>
          <input type="hidden" name="id" value={role.id} />
          <button className="linkbtn danger" type="submit" disabled={dPending}>Supprimer ce profil</button>
          {dstate.message && <p role="status" className={dstate.ok ? 'notice' : 'notice err'}>{dstate.message}</p>}
        </form>
      )}
    </fieldset>
  )
}
