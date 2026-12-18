'use client'

export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="fr">
      <body style={{ fontFamily: 'system-ui, sans-serif', padding: '64px 24px', maxWidth: 640, margin: '0 auto' }}>
        <h1>Le site est momentanément indisponible</h1>
        <p>Une erreur inattendue est survenue. Réessayez dans un instant ; si cela continue, contactez AITECH.</p>
        <button type="button" onClick={() => retry()}>Réessayer</button>
      </body>
    </html>
  )
}
