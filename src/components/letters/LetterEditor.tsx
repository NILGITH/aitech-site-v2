'use client'
import { startTransition, useActionState, useRef, useState } from 'react'
import LetterFiles from './LetterFiles'
import { parseLetterFiles } from '@/lib/letter-files'
import { aiDraftLetter, requestValidation, saveLetter, type LState } from '@/app/letters-actions'
import VoiceButton from '@/components/VoiceButton'
import { letterTag, type Letter } from '@/lib/letters'

const init: LState = { ok: false, message: '' }

export default function LetterEditor({ letter, members, locked, context, base }: { letter: Letter; members: { name: string; email: string }[]; locked: boolean; context: string; base: string }) {
  const [save, saveAction, saving] = useActionState(saveLetter, init)
  const [ai, aiAction, drafting] = useActionState(aiDraftLetter, init)
  const [subject, setSubject] = useState(letter.subject)
  const [body, setBody] = useState(letter.body)
  const [tag, setTag] = useState(letter.tag ?? '')
  const [file, setFile] = useState<File | null>(null)
  const [fileErr, setFileErr] = useState('')
  const pick = useRef<HTMLInputElement>(null)
  const [ins, setIns] = useState(context ? 'Rédige le courrier adapté au contexte.' : '')
  const listed = new Set(members.map((m) => m.email))
  const extra = letter.cc_emails.filter((e) => !listed.has(e)).join(', ')
  return (
    <form className="qe" action={saveAction}>
      <input type="hidden" name="id" value={letter.id} />
      <input type="hidden" name="context" value={context} />
      <input type="hidden" name="base" value={base} />
      <fieldset disabled={locked} className="qe-set">
        <div className="a-card qe-card">
          <h2 className="h3">Destinataire</h2>
          <div className="two">
            <div className="field"><label htmlFor="l-client">Entreprise ou client</label><input id="l-client" name="client_name" defaultValue={letter.client_name} required /></div>
            <div className="field"><label htmlFor="l-rec">Nom du destinataire</label><input id="l-rec" name="recipient_name" defaultValue={letter.recipient_name ?? ''} /></div>
          </div>
          <div className="field"><label htmlFor="l-mail">E-mail du destinataire</label><input id="l-mail" name="email" type="email" defaultValue={letter.email ?? ''} /></div>
        </div>

        <div className="a-card qe-card">
          <h2 className="h3">Rédaction avec l’assistant IA</h2>
          <div className="field"><label htmlFor="l-ins">Que doit dire le courrier ?</label><textarea id="l-ins" name="instruction" rows={3} value={ins} onChange={(e) => setIns(e.target.value)} placeholder="ex. Relancer poliment le paiement de la facture, rappeler l’échéance dépassée et proposer un échéancier." /></div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}><VoiceButton value={ins} onChange={setIns} disabled={locked} /><span className="muted">Dictez votre demande à la voix</span></div>
          <div className="field">
            <label htmlFor="l-file">ou déposez le courrier reçu / un document pour y répondre (PDF, image, Word, e-mail .eml, texte — 3,8 Mo max)</label>
            <input id="l-file" ref={pick} type="file" accept=".pdf,.docx,.eml,.txt,.md,.csv,.html,.htm,.png,.jpg,.jpeg,.webp"
              onChange={(e) => { const f = e.target.files?.[0] ?? null; if (f && f.size > 3.8 * 1024 * 1024) { setFileErr('Fichier trop lourd (3,8 Mo maximum).'); e.target.value = ''; setFile(null); return } setFileErr(''); setFile(f) }} />
            {fileErr && <p role="alert" className="notice err">{fileErr}</p>}
          </div>
          <button type="button" className="btn small" disabled={drafting || locked} style={{ alignSelf: 'flex-start' }}
            onClick={(e) => { const form = e.currentTarget.closest('form'); if (!form) return; const fd = new FormData(); for (const [k, v] of new FormData(form)) if (typeof v === 'string') fd.set(k, v); fd.delete('id'); fd.set('id', letter.id); if (file) fd.set('file', file); startTransition(() => aiAction(fd)) }}>
            {drafting ? 'Rédaction…' : file ? 'Rédiger la réponse avec l’IA' : 'Rédiger avec l’IA'}</button>
          {ai.message && <p role="status" className={ai.ok ? 'notice' : 'notice err'}>{ai.message}</p>}
          {ai.ok && ai.body && (
            <div className="tk-steps"><strong>{ai.subject}</strong><p style={{ whiteSpace: 'pre-wrap' }}>{ai.body}</p>
              <button type="button" className="btn small" onClick={() => { setSubject(ai.subject || subject); setBody(ai.body!) }}>Utiliser cette proposition</button></div>
          )}
        </div>

        <div className="a-card qe-card">
          <h2 className="h3">Courrier</h2>
          <div className="field"><label htmlFor="l-sub">Objet *</label><input id="l-sub" name="subject" value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} /></div>
          <div className="field"><label htmlFor="l-tag">Libellé d’en-tête (à droite du logo)</label><input id="l-tag" name="tag" value={tag} maxLength={60} onChange={(e) => setTag(e.target.value)} placeholder={letterTag(subject, body, letter.kind)} /><small className="muted">Laissez vide pour un libellé automatique selon l’objet (affiché en grisé). Exemple : OFFRE COMMERCIALE.</small></div>
          <div className="field"><label htmlFor="l-body">Texte du courrier *</label><textarea id="l-body" name="body" rows={16} value={body} onChange={(e) => setBody(e.target.value)} /></div>
          <p className="muted">La date, la référence, l’en-tête AITECH, la signature et le cachet du DG sont ajoutés automatiquement au PDF, après validation.</p>
        </div>

        <div className="a-card qe-card">
          <h2 className="h3">Membres en copie</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 18px' }}>
            {members.map((m) => <label key={m.email} style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" name="cc" value={m.email} defaultChecked={letter.cc_emails.includes(m.email)} style={{ width: 'auto', minHeight: 0 }} />{m.name}</label>)}
          </div>
          <div className="field"><label htmlFor="l-cc">Autres adresses en copie (séparées par une virgule)</label><input id="l-cc" name="cc_extra" defaultValue={extra} /></div>
        </div>

        <div className="a-card qe-card">
          <h2 className="h3">Pièces jointes</h2>
          <LetterFiles initial={parseLetterFiles(letter.files)} />
          <p className="muted">Ces fichiers partent en pièces jointes de l’e-mail, avec le courrier en PDF (8 Mo par fichier, 20 Mo au total, 10 fichiers au plus).</p>
        </div>
      </fieldset>
      {save.message && <p role="status" className={save.ok ? 'notice' : 'notice err'}>{save.message}</p>}
      {!locked && <div className="qe-actions"><button className="btn" type="submit" disabled={saving || drafting}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button>{letter.status !== 'a_valider' && <button className="btn dark" type="submit" formAction={requestValidation} disabled={saving || drafting}>Enregistrer et demander la validation du DG</button>}</div>}
    </form>
  )
}
