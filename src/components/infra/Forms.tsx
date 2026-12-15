'use client'
import { useActionState, useState } from 'react'
import type { Opt, SubOpt } from '@/lib/infra'
import { addComment, createTicket, otpAction, type OtpState, type TicketState } from '@/app/infra-actions'

const START: OtpState = { step: 'target' }

export function OtpForm({ slug, domain }: { slug: string; domain?: string | null }) {
  const [s, action, pending] = useActionState(otpAction, START)
  const company = Boolean(slug)
  return (
    <form action={action} className="pt-card" aria-live="polite">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="step" value={s.step} />
      {s.step === 'target' ? (
        <>
          <h2>Connexion</h2>
          <p className="pt-muted">{company ? `Saisissez votre adresse e-mail professionnelle${domain ? ` (@${domain})` : ''}. Un code à 6 chiffres vous est envoyé par e-mail.` : 'Saisissez votre numéro WhatsApp. Nous vous envoyons un code à 6 chiffres.'}</p>
          <label htmlFor="otp-target">{company ? 'Adresse e-mail professionnelle' : 'Numéro WhatsApp'}</label>
          <input id="otp-target" name="target" type={company ? 'email' : 'tel'} required autoComplete={company ? 'email' : 'tel'} inputMode={company ? 'email' : 'tel'} placeholder={company ? `prenom@${domain || 'entreprise.com'}` : '07 00 00 00 00'} />
        </>
      ) : (
        <>
          <h2>Saisissez votre code</h2>
          <input type="hidden" name="target" value={s.target} />
          <label htmlFor="otp-code">Code reçu</label>
          <input id="otp-code" name="code" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="000000" autoFocus className="pt-code" />
        </>
      )}
      {s.message && <p role="status" className={s.error ? 'pt-msg err' : 'pt-msg'}>{s.message}</p>}
      <button type="submit" className="pt-btn" disabled={pending}>{pending ? 'Un instant…' : s.step === 'target' ? 'Recevoir mon code' : 'Me connecter'}</button>
      {s.step === 'code' && <button type="button" className="pt-link" onClick={() => window.location.reload()}>Changer d’identifiant ou redemander un code</button>}
    </form>
  )
}

const NONE: TicketState = {}
const ICONS: Record<string, string> = {
  assistance: 'M12 21a9 9 0 1 0-9-9M12 17v.01M9.6 9.5a2.6 2.6 0 0 1 4.9 1c0 1.7-2.5 2-2.5 3.5',
  maintenance: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z',
  incident: 'M12 3 2 20h20L12 3zM12 10v4M12 17v.01',
  information: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8v.01',
  videosurveillance: 'M3 8h12v8H3zM15 11l6-3v8l-6-3',
}

type Step = 'type' | 'option' | 'sub' | 'details'
const ORDER: Step[] = ['type', 'option', 'sub', 'details']
const LABEL: Record<Step, string> = { type: 'Type', option: 'Besoin', sub: 'Précision', details: 'Détails' }
const DOT: Record<string, string> = { basse: 'Pas pressé', normale: 'Normale', haute: 'Importante', urgente: 'Urgente' }

function Ico({ k }: { k: string }) {
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[k] ?? ICONS.assistance} /></svg>
}

/** Demande en étapes : chaque choix ouvre automatiquement l'étape suivante. */
export function TicketForm({ kinds, hints, icons = {}, options, askName }: { kinds: Record<string, string>; hints: Record<string, string>; icons?: Record<string, string>; options: Opt[]; askName: boolean }) {
  const [s, action, pending] = useActionState(createTicket, NONE)
  const [step, setStep] = useState<Step>('type')
  const [dir, setDir] = useState<1 | -1>(1)
  const [picked, setPicked] = useState('')
  const [kind, setKind] = useState('')
  const [optId, setOptId] = useState('')
  const [subId, setSubId] = useState('')
  const [name, setName] = useState('')
  const [subject, setSubject] = useState('')
  const [desc, setDesc] = useState('')
  const [prio, setPrio] = useState('normale')
  const opts = options.filter((o) => o.kind === kind)
  const opt = opts.find((o) => o.id === optId)
  const sub = opt?.subs.find((x) => x.id === subId)
  const visible = ORDER.filter((k) => k === 'type' || k === 'details' || (k === 'option' && (!kind || opts.length > 0)) || (k === 'sub' && (!opt || opt.subs.length > 0) && (!kind || opts.length > 0)))
  const idx = visible.indexOf(step)
  const go = (to: Step, from: Step = step) => { setDir(ORDER.indexOf(to) >= ORDER.indexOf(from) ? 1 : -1); setStep(to) }
  // Le choix se voit un instant (effet), puis l'étape suivante s'ouvre toute seule.
  const choose = (id: string, apply: () => void, next: Step) => { setPicked(id); apply(); window.setTimeout(() => { setPicked(''); go(next) }, 320) }
  const pickKind = (k: string) => choose(`k-${k}`, () => { setKind(k); setOptId(''); setSubId(''); setSubject(''); setPrio('normale') }, options.some((o) => o.kind === k) ? 'option' : 'details')
  const pickOpt = (o: Opt) => choose(`o-${o.id}`, () => { setOptId(o.id); setSubId(''); setSubject(o.subs.length ? '' : o.label) }, o.subs.length ? 'sub' : 'details')
  const pickSub = (x: SubOpt) => choose(`s-${x.id}`, () => { setSubId(x.id); setPrio(x.priority); setSubject(x.label) }, 'details')
  const back = () => { const prev = visible[idx - 1]; if (prev) go(prev) }
  const hint = sub?.hint || opt?.hint
  const crumbs: [Step, string][] = [['type', kinds[kind]], ['option', opt?.label ?? ''], ['sub', sub?.label ?? '']]
  return (
    <form action={action} className="pt-card pw">
      <h2>Nouvelle demande</h2>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="option" value={optId} />
      <input type="hidden" name="suboption" value={subId} />
      <ol className="pw-steps" aria-label="Étapes de la demande">
        {visible.map((k, i) => (
          <li key={k} className={i < idx ? 'done' : i === idx ? 'now' : ''} aria-current={i === idx ? 'step' : undefined}>
            <button type="button" disabled={i >= idx} onClick={() => go(k)} aria-label={`${LABEL[k]}${i < idx ? ' (modifier)' : ''}`}><span>{i < idx ? '✓' : i + 1}</span><em>{LABEL[k]}</em></button>
          </li>
        ))}
      </ol>
      <div className="pw-bar" aria-hidden="true"><span style={{ width: `${visible.length > 1 ? (idx / (visible.length - 1)) * 100 : 0}%` }} /></div>

      <div className={`pw-panel ${dir > 0 ? 'fwd' : 'bwd'}`} key={step}>
        {step === 'type' && (
          <>
            <p className="pw-q">De quoi avez-vous besoin ?</p>
            <div className="pw-grid">
              {Object.entries(kinds).map(([k, l], i) => (
                <button type="button" key={k} style={{ ['--i' as string]: i }} className={`pw-card${kind === k ? ' sel' : ''}${picked === `k-${k}` ? ' pick' : ''}`} onClick={() => pickKind(k)}>
                  <span className="pw-ico"><Ico k={icons[k] ?? k} /></span><b>{l}</b><small>{hints[k]}</small>
                </button>
              ))}
            </div>
          </>
        )}
        {step === 'option' && (
          <>
            <p className="pw-q">Précisez votre besoin</p>
            <div className="pw-list">
              {opts.map((o, i) => (
                <button type="button" key={o.id} style={{ ['--i' as string]: i }} className={`pw-row${optId === o.id ? ' sel' : ''}${picked === `o-${o.id}` ? ' pick' : ''}`} onClick={() => pickOpt(o)}>
                  <span className="pw-ico sm"><Ico k={icons[kind] ?? kind} /></span><span><b>{o.label}</b>{o.description && <small>{o.description}</small>}</span><i aria-hidden="true">›</i>
                </button>
              ))}
            </div>
          </>
        )}
        {step === 'sub' && opt && (
          <>
            <p className="pw-q">Quel est le cas précis ?</p>
            <div className="pw-list">
              {opt.subs.map((x, i) => (
                <button type="button" key={x.id} style={{ ['--i' as string]: i }} className={`pw-row${subId === x.id ? ' sel' : ''}${picked === `s-${x.id}` ? ' pick' : ''}`} onClick={() => pickSub(x)}>
                  <span className={`pw-dot ${x.priority}`} title={`Urgence proposée : ${DOT[x.priority]}`} /><span><b>{x.label}</b>{x.description && <small>{x.description}</small>}</span><i aria-hidden="true">›</i>
                </button>
              ))}
            </div>
          </>
        )}
        {step === 'details' && (
          <>
            <div className="pw-sum" style={{ ['--i' as string]: 0 }}>
              <span className="pw-ico sm"><Ico k={kind} /></span>
              <span className="pw-path">{crumbs.filter(([, t]) => t).map(([st, t], i) => <span key={st}>{i > 0 && ' › '}<button type="button" onClick={() => go(st)}>{t}</button></span>)}</span>
            </div>
            {askName && <div className="pw-f" style={{ ['--i' as string]: 1 }}><label htmlFor="t-name">Votre nom *</label><input id="t-name" name="name" required maxLength={120} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></div>}
            <div className="pw-f" style={{ ['--i' as string]: 2 }}><label htmlFor="t-subject">Sujet *</label><input id="t-subject" name="subject" required maxLength={200} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Ex. : la caméra de l’entrée n’enregistre plus" /></div>
            <div className="pw-f" style={{ ['--i' as string]: 3 }}><label htmlFor="t-desc">Description *</label><textarea id="t-desc" name="description" rows={4} required maxLength={5000} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder={hint || 'Ce qui se passe, depuis quand, sur quel équipement ou quel site…'} /></div>
            <div className="pw-f" style={{ ['--i' as string]: 4 }}>
              <label>Urgence</label>
              <div className="pw-prio" role="radiogroup" aria-label="Urgence">
                {Object.entries(DOT).map(([k, l]) => <button type="button" key={k} role="radio" aria-checked={prio === k} className={`${k}${prio === k ? ' on' : ''}`} onClick={() => setPrio(k)}>{l}</button>)}
              </div>
              <input type="hidden" name="priority" value={prio} />
              <small className="pt-muted">{prio === 'urgente' ? 'Tout est arrêté : un technicien est alerté tout de suite.' : prio === 'haute' ? 'Cela bloque une partie du travail.' : prio === 'basse' ? 'Aucune urgence.' : 'Traitement dans les délais habituels.'}</small>
            </div>
            {s.message && <p role="alert" className="pt-msg err">{s.message}</p>}
          </>
        )}
      </div>
      <div className="pw-foot">
        {idx > 0 ? <button type="button" className="pt-link" onClick={back}>← Retour</button> : <span />}
        {step === 'details' && <button type="submit" className="pt-btn" disabled={pending || !kind}>{pending ? 'Envoi en cours…' : 'Envoyer ma demande'}</button>}
      </div>
    </form>
  )
}

export function CommentForm({ id }: { id: string }) {
  const [s, action, pending] = useActionState(addComment, NONE)
  return (
    <form action={action} className="pt-card" key={s.ok ? 'sent' : 'edit'}>
      <input type="hidden" name="id" value={id} />
      <label htmlFor="c-body">Ajouter un message</label>
      <textarea id="c-body" name="body" rows={3} required maxLength={3000} placeholder="Une précision, une réponse au technicien…" />
      {s.message && <p role={s.ok ? 'status' : 'alert'} className={s.ok ? 'pt-msg' : 'pt-msg err'}>{s.message}</p>}
      <button type="submit" className="pt-btn" disabled={pending}>{pending ? 'Envoi…' : 'Envoyer'}</button>
    </form>
  )
}
