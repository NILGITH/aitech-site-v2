'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import PayButton from './PayButton'
import type { Pay } from '@/app/actions'

const SECONDS = 6

/** Fenêtre bien visible après l'envoi d'un formulaire, puis retour automatique à l'accueil.
 *  Quand un paiement en ligne est proposé, la fenêtre reste ouverte : le client choisit quand repartir. */
export default function SuccessPopup({ message, pay }: { message: string; pay?: Pay }) {
  const router = useRouter()
  const [left, setLeft] = useState(SECONDS)
  useEffect(() => {
    if (pay) return
    const t = setInterval(() => setLeft((n) => n - 1), 1000)
    return () => clearInterval(t)
  }, [pay])
  useEffect(() => { if (!pay && left <= 0) router.push('/') }, [left, pay, router])
  return (
    <div className="popup-back" role="dialog" aria-modal="true" aria-labelledby="popup-title">
      <div className="popup">
        <span className="popup-ico" aria-hidden="true">✓</span>
        <h2 id="popup-title" className="h3">C’est bien enregistré</h2>
        <p role="status">{message}</p>
        {pay && <PayButton pay={pay} />}
        {!pay && <p className="muted" style={{ fontSize: 14 }}>Retour à l’accueil dans {Math.max(left, 0)} s…</p>}
        <button type="button" className="btn" onClick={() => router.push('/')}>{pay ? 'Payer plus tard, retourner à l’accueil' : 'Retourner à l’accueil'}</button>
      </div>
    </div>
  )
}
