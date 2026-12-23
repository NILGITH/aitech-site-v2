import 'server-only'
import { ADMIN_URL } from '@/lib/site'

/** Connexion Microsoft 365 / Outlook (Microsoft Graph, lecture seule du courrier). Variables Vercel : MS_CLIENT_ID, MS_CLIENT_SECRET, MS_TENANT (facultatif). */
const tenant = () => process.env.MS_TENANT || 'common'
export const msConfigured = () => !!(process.env.MS_CLIENT_ID && process.env.MS_CLIENT_SECRET)
export const msRedirect = `${ADMIN_URL}/api/ms/callback`
const SCOPE = 'offline_access User.Read Mail.Read'

export function msAuthUrl(state: string) {
  const q = new URLSearchParams({ client_id: process.env.MS_CLIENT_ID!, response_type: 'code', redirect_uri: msRedirect, response_mode: 'query', scope: SCOPE, state, prompt: 'select_account' })
  return `https://login.microsoftonline.com/${tenant()}/oauth2/v2.0/authorize?${q}`
}
async function token(params: Record<string, string>): Promise<{ access: string; refresh: string } | null> {
  const r = await fetch(`https://login.microsoftonline.com/${tenant()}/oauth2/v2.0/token`, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.MS_CLIENT_ID!, client_secret: process.env.MS_CLIENT_SECRET!, scope: SCOPE, redirect_uri: msRedirect, ...params }), signal: AbortSignal.timeout(20000),
  }).catch(() => null)
  if (!r?.ok) return null
  const j = await r.json() as { access_token?: string; refresh_token?: string }
  return j.access_token ? { access: j.access_token, refresh: j.refresh_token ?? params.refresh_token ?? '' } : null
}
export const msExchange = (code: string) => token({ grant_type: 'authorization_code', code })
export const msRefresh = (refresh_token: string) => token({ grant_type: 'refresh_token', refresh_token })

export async function msMe(access: string): Promise<string | null> {
  const r = await fetch('https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName', { headers: { authorization: `Bearer ${access}` }, signal: AbortSignal.timeout(15000) }).catch(() => null)
  if (!r?.ok) return null
  const j = await r.json() as { mail?: string; userPrincipalName?: string }
  return (j.mail || j.userPrincipalName || '').toLowerCase() || null
}
export type GraphMail = { id: string; from: string; subject: string; date: string; text: string }
/** E-mails reçus depuis `since`, corps en texte brut tronqué. */
export async function msInbox(access: string, since: Date, top = 25): Promise<GraphMail[] | null> {
  const q = new URLSearchParams({ $top: String(top), $orderby: 'receivedDateTime desc', $filter: `receivedDateTime ge ${since.toISOString()}`, $select: 'id,subject,from,receivedDateTime,body' })
  const r = await fetch(`https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?${q}`, { headers: { authorization: `Bearer ${access}`, Prefer: 'outlook.body-content-type="text"' }, signal: AbortSignal.timeout(30000) }).catch(() => null)
  if (!r?.ok) return null
  const j = await r.json() as { value?: { id: string; subject?: string; receivedDateTime?: string; from?: { emailAddress?: { name?: string; address?: string } }; body?: { content?: string } }[] }
  return (j.value ?? []).map((m) => ({ id: m.id, from: `${m.from?.emailAddress?.name ?? ''} <${m.from?.emailAddress?.address ?? ''}>`.trim(), subject: m.subject ?? '(sans objet)', date: (m.receivedDateTime ?? '').slice(0, 10), text: (m.body?.content ?? '').replace(/\s+/g, ' ').slice(0, 1200) }))
}
