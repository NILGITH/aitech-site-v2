'use client'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

type Rec = { lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null; onstart: (() => void) | null }
type Ctor = new () => Rec
const ctor = (): Ctor | null => (typeof window === 'undefined' ? null : ((window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: Ctor }).webkitSpeechRecognition ?? null))
const noop = () => () => {}
const DENIED = 'Le micro est bloqué pour ce site. Cliquez sur le cadenas (ou l’icône réglages) à gauche de l’adresse, passez « Microphone » sur Autoriser, puis rechargez la page.'

/** Dictée vocale (français) : le texte parlé s'ajoute au champ ; fonctionne sur Chrome, Edge et Safari. */
export default function VoiceButton({ value, onChange, onDone, disabled, lang = 'fr-FR' }: { value: string; onChange: (v: string) => void; onDone?: (v: string) => void; disabled?: boolean; lang?: string }) {
  const supported = useSyncExternalStore(noop, () => !!ctor(), () => false)
  const [on, setOn] = useState(false)
  const [err, setErr] = useState('')
  const [hint, setHint] = useState(false)
  const rec = useRef<Rec | null>(null)
  const latest = useRef(value)
  useEffect(() => { latest.current = value })
  if (!supported) return null

  async function toggle() {
    if (on) { rec.current?.stop(); return }
    const C = ctor(); if (!C) return
    setErr('')
    // État de l'autorisation du micro : on prévient avant que le navigateur ne demande, et on explique comment débloquer.
    try {
      const st = await navigator.permissions?.query({ name: 'microphone' as PermissionName })
      if (st?.state === 'denied') { setErr(DENIED); return }
      if (st?.state === 'prompt') setHint(true)
    } catch { /* Safari : pas d'API de permissions, le navigateur demandera lui-même */ }
    const r = new C()
    const base = latest.current.trim()
    let final = ''
    r.lang = lang; r.continuous = true; r.interimResults = true
    r.onresult = (e) => {
      let interim = ''
      final = ''
      for (let i = 0; i < e.results.length; i++) { const res = e.results[i]; const t = res[0].transcript; if (res.isFinal) final += t; else interim += t }
      const text = `${base}${base ? ' ' : ''}${final}${interim}`.trim()
      latest.current = text
      onChange(text)
    }
    r.onerror = (e) => setErr(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? DENIED : e.error === 'audio-capture' ? 'Aucun micro détecté sur cet appareil.' : e.error === 'no-speech' ? 'Aucune voix détectée.' : 'La dictée a été interrompue.')
    r.onend = () => { setOn(false); setHint(false); rec.current = null; if (latest.current.trim() && latest.current.trim() !== base) onDone?.(latest.current.trim()) }
    rec.current = r
    r.onstart = () => setHint(false)
    try { r.start(); setOn(true) } catch { setErr('Le micro est déjà utilisé.') }
  }
  return (
    <>
      <button type="button" className={`voice-btn${on ? ' on' : ''}`} onClick={toggle} disabled={disabled} aria-pressed={on} aria-label={on ? 'Arrêter la dictée' : 'Dicter à la voix'} title={on ? 'Arrêter la dictée' : 'Dicter à la voix (français)'}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
      </button>
      {on && <span className="sr-only" role="status">Dictée en cours</span>}
      {hint && !err && <span className="notice" role="status" style={{ fontSize: 13 }}>Le navigateur va demander l’accès au micro : cliquez sur « Autoriser ».</span>}
      {err && <span className="notice err" role="alert" style={{ fontSize: 13 }}>{err}</span>}
    </>
  )
}
