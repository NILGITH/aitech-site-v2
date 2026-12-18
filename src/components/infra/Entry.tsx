'use client'
import { useEffect, useState, type CSSProperties } from 'react'
import { OtpForm } from './Forms'
import InstallApp from '@/components/InstallApp'

type Brand = { name: string; logo_url: string | null; welcome: string | null; accent: string | null; hours: string | null; help_text: string | null; domain?: string | null }

function theme(accent: string | null): CSSProperties {
  const hex = accent && /^#[0-9a-fA-F]{6}$/.test(accent) ? accent : '#318CF7'
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return { ['--pt-accent' as string]: hex, ['--pt-on' as string]: lum > 0.6 ? '#0B2545' : '#FFFFFF' }
}

/** Lien d'une entreprise : page de bienvenue animée, puis interface de connexion à son nom. */
export default function Entry({ slug, brand }: { slug: string; brand: Brand }) {
  const own = !slug // lien général : page AITECH uniquement
  const [phase, setPhase] = useState<'splash' | 'login'>('splash')
  const key = `pt-welcomed-${slug || 'aitech'}`
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage n'existe que côté navigateur
    try { if (sessionStorage.getItem(key)) { setPhase('login'); return } } catch { /* stockage indisponible */ }
    const t = window.setTimeout(() => go(), 4200)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  function go() {
    try { sessionStorage.setItem(key, '1') } catch { /* stockage indisponible */ }
    setPhase('login')
  }
  const letters = Array.from(brand.name)
  return (
    <div className="pt pt-entry" style={theme(brand.accent)} data-phase={phase}>
      {phase === 'splash' ? (
        <section className="pt-splash" aria-label={`Bienvenue chez ${brand.name}`}>
          <div className="pt-orbs" aria-hidden="true">{Array.from({ length: 16 }, (_, i) => <i key={i} style={{ ['--i' as string]: i }} />)}</div>
          <div className="pt-stage">
            <div className="pt-rings" aria-hidden="true"><span /><span /><span /></div>
            <div className="pt-mark">
              {brand.logo_url ? <img src={brand.logo_url} alt={brand.name} /> : <b>{brand.name.slice(0, 2).toUpperCase()}</b>}
              <span className="pt-shine" aria-hidden="true" />
            </div>
          </div>
          <p className="pt-hello">Bienvenue</p>
          <h1 className="pt-name" aria-label={brand.name}>{letters.map((c, i) => <span key={i} aria-hidden="true" style={{ ['--d' as string]: `${0.9 + i * 0.045}s` }}>{c === ' ' ? ' ' : c}</span>)}</h1>
          <p className="pt-sub">{own ? 'Assistance et infogérance informatique' : 'Votre espace assistance et infogérance'}</p>
          <div className="pt-bar" aria-hidden="true"><span /></div>
          <button type="button" className="pt-enter" onClick={go}>Accéder à mon espace</button>
          {!own && <p className="pt-by"><img src="/images/logo.png" alt="" />Assistance par AITECH Côte d’Ivoire</p>}
          <InstallApp className="install-app dark" />
        </section>
      ) : (
        <section className="pt-sign">
          <div className="pt-sign-card">
            <aside className="pt-sign-side">
              <div className="pt-sign-logo">{brand.logo_url ? <img src={brand.logo_url} alt={brand.name} /> : <b>{brand.name.slice(0, 2).toUpperCase()}</b>}</div>
              <h1>{brand.name}</h1>
              <p>{brand.welcome || 'Signalez un problème, demandez une maintenance ou posez une question. Votre demande est suivie jusqu’à sa résolution.'}</p>
              {!own && <div className="pt-sign-badge"><img src="/images/logo.png" alt="AITECH" /><span>Espace assistance de<b>{brand.name}</b></span></div>}
              {(brand.hours || brand.help_text) && <small>{[brand.hours && `Support : ${brand.hours}`, brand.help_text].filter(Boolean).join(' · ')}</small>}
            </aside>
            <div className="pt-sign-form">
              <OtpForm slug={slug} domain={brand.domain} />
              <p className="pt-sign-note">{own ? 'Le code à 6 chiffres vous est envoyé par WhatsApp.' : 'Le code à 6 chiffres vous est envoyé par e-mail.'}</p>
              <InstallApp className="install-app pt" />
            </div>
          </div>
        </section>
      )}
    </div>
  )
}
