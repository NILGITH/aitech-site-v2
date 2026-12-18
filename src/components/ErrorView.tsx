'use client'
import { useEffect } from 'react'

/** Affichage commun des erreurs d'une section : message clair, bouton pour réessayer, numéro de suivi à communiquer. */
export default function ErrorView({ error, retry, title = 'Une erreur est survenue' }: { error: unknown; retry: () => void; title?: string }) {
  const digest = typeof error === 'object' && error !== null && 'digest' in error ? String((error as { digest: unknown }).digest) : null
  useEffect(() => { console.error(error) }, [error])
  return (
    <div className="wrap stack" role="alert" style={{ maxWidth: 640, gap: 16, padding: '64px 20px' }}>
      <h1 className="h2">{title}</h1>
      <p>Votre saisie n&apos;est pas perdue côté serveur. Réessayez ; si le problème continue, prévenez l&apos;équipe technique{digest ? ` en donnant ce numéro : ${digest}` : ''}.</p>
      <div className="row"><button type="button" className="btn" onClick={() => retry()}>Réessayer</button></div>
    </div>
  )
}
