import type { Instrumentation } from 'next'

/**
 * Suivi des erreurs serveur : chaque erreur est écrite en une ligne JSON dans les journaux du serveur
 * et, si ERROR_WEBHOOK_URL est renseigné (Slack, Teams, Discord, outil maison), envoyée à cette adresse.
 * Un même message n'est transmis qu'une fois toutes les 5 minutes pour ne pas inonder la messagerie.
 */
const recent = new Map<string, number>()

export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const message = err instanceof Error ? err.message : String(err)
  const digest = typeof err === 'object' && err !== null && 'digest' in err ? String((err as { digest: unknown }).digest) : undefined
  const entry = { level: 'error', at: new Date().toISOString(), message, digest, path: request.path, method: request.method, route: context.routePath, kind: context.routeType }
  console.error(JSON.stringify(entry))

  const url = process.env.ERROR_WEBHOOK_URL
  if (!url) return
  const key = `${context.routePath}|${message}`.slice(0, 300)
  const now = Date.now()
  if ((recent.get(key) ?? 0) > now - 5 * 60_000) return
  recent.set(key, now)
  if (recent.size > 200) recent.clear()
  try {
    await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(4000),
      body: JSON.stringify({ text: `Erreur AITECH (${context.routeType}) ${request.method} ${request.path} : ${message}${digest ? ` [${digest}]` : ''}`, ...entry }),
    })
  } catch { /* le suivi ne doit jamais aggraver l'erreur */ }
}
