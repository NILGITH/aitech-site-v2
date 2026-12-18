'use client'
import { useActionState } from 'react'
import { requestRun, saveSearchSettings } from '@/app/commercial-actions'
import { NETWORKS, SEARCH_TARGETS, type SearchSettings } from '@/lib/commercial'
import type { FormState } from '@/app/actions'

const init: FormState = { ok: false, message: '' }

export function RunButtons({ busy }: { busy: boolean }) {
  const [s, action, pending] = useActionState(requestRun, init)
  return (
    <form action={action} className="crm-run-btns" aria-busy={pending}>
      <button className="btn" name="kind" value="recherche" type="submit" disabled={pending || busy}>Relancer la recherche</button>
      <button className="btn small" name="kind" value="mise_a_jour" type="submit" disabled={pending || busy}>Mettre à jour les pistes</button>
      <button className="btn small dark" name="kind" value="les_deux" type="submit" disabled={pending || busy}>Tout relancer</button>
      {s.message && <p role="status" className={`notice${s.ok ? '' : ' err'}`} style={{ flexBasis: '100%', margin: 0 }}>{s.message}</p>}
    </form>
  )
}

export function SettingsForm({ cfg }: { cfg: SearchSettings }) {
  const [s, action, pending] = useActionState(saveSearchSettings, init)
  return (
    <form action={action} className="crm-panel">
      <h3>Prospection automatique sur les réseaux</h3>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 600 }}><input type="checkbox" name="enabled" defaultChecked={cfg.enabled} style={{ width: 'auto', minHeight: 0 }} />Recherche quotidienne activée (du lundi au vendredi)</label>
      <div><p className="muted" style={{ margin: '0 0 6px' }}>Où chercher</p>
        <div className="crm-checks">{Object.entries(NETWORKS).map(([k, v]) => <label key={k}><input type="checkbox" name="networks" value={k} defaultChecked={cfg.networks.includes(k)} />{v}</label>)}</div></div>
      <div><p className="muted" style={{ margin: '0 0 6px' }}>Qui chercher</p>
        <div className="crm-checks">{Object.entries(SEARCH_TARGETS).map(([k, v]) => <label key={k}><input type="checkbox" name="targets" value={k} defaultChecked={cfg.targets.includes(k)} />{v}</label>)}</div></div>
      <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
        <div className="field" style={{ flex: 1, minWidth: 240 }}><label>Mots-clés ou secteurs à privilégier</label><input name="keywords" defaultValue={cfg.keywords} maxLength={600} placeholder="Ex. vidéosurveillance, banque, école, Cocody" /></div>
        <div className="field"><label>Pistes maximum par jour</label><input name="max_per_day" type="number" min={1} max={20} defaultValue={cfg.max_per_day} /></div>
      </div>
      {s.message && <p role="status" className={`notice${s.ok ? '' : ' err'}`}>{s.message}</p>}
      <button className="btn" type="submit" disabled={pending} style={{ justifySelf: 'start' }}>{pending ? 'Enregistrement…' : 'Enregistrer les réglages'}</button>
    </form>
  )
}
