import Link from 'next/link'

/** Bouton « œil » : consulter l'aperçu (PDF) d'un document terminé, sans pouvoir le modifier. */
export default function EyeLink({ href, label = 'Consulter l’aperçu' }: { href: string; label?: string }) {
  return (
    <Link href={href} className="a-eye" title={label} aria-label={label} target="_blank">
      <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
    </Link>
  )
}
