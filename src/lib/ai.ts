import 'server-only'
import { loadConfig } from './notify'

/**
 * Routeur IA : Claude d'abord, puis Gemini, DeepSeek et ChatGPT.
 * Quand un fournisseur n'a plus de quota, refuse la clé ou tombe en panne, le suivant prend le relais automatiquement.
 * Les clés viennent de Paramètres › Assistance IA (chiffrées en base) ou des variables d'environnement Vercel
 * ANTHROPIC_API_KEY, GEMINI_API_KEY, DEEPSEEK_API_KEY, OPENAI_API_KEY.
 */
export type Provider = 'claude' | 'gemini' | 'deepseek' | 'openai'
export const PROVIDERS: { id: Provider; label: string }[] = [
  { id: 'claude', label: 'Claude' }, { id: 'gemini', label: 'Gemini' }, { id: 'deepseek', label: 'DeepSeek' }, { id: 'openai', label: 'ChatGPT' },
]
export type AiDoc = { kind: 'pdf'; base64: string; name: string } | { kind: 'image'; base64: string; mime: string; name: string } | { kind: 'text'; text: string }
export type AiReq = { system?: string; messages: { role: 'user' | 'assistant'; content: string }[]; doc?: AiDoc; maxTokens?: number }
export type AiRes = { ok: boolean; text: string; provider?: Provider; tried: { provider: Provider; reason: string }[]; message: string }

type Keys = Partial<Record<Provider, string>> & { claudeModel?: string | null }
async function keys(): Promise<Keys> {
  const c = await loadConfig().catch(() => null) as (Record<string, unknown> & { anthropicKey?: string | null; anthropic_model?: string | null }) | null
  const dec = async (v: unknown) => { if (typeof v !== 'string' || !v) return undefined; const { decrypt } = await import('./payment'); return decrypt(v) ?? undefined }
  return {
    claude: c?.anthropicKey || process.env.ANTHROPIC_API_KEY || undefined,
    gemini: (await dec(c?.gemini_key_enc)) || process.env.GEMINI_API_KEY || undefined,
    deepseek: (await dec(c?.deepseek_key_enc)) || process.env.DEEPSEEK_API_KEY || undefined,
    openai: (await dec(c?.openai_key_enc)) || process.env.OPENAI_API_KEY || undefined,
    claudeModel: c?.anthropic_model,
  }
}
/** Explique pourquoi aucune clé n'est utilisable (lecture des réglages impossible, clé illisible ou absente). */
export async function aiWhyNone(): Promise<string> {
  const c = await loadConfig().catch(() => null) as Record<string, unknown> | null
  if (!c) return "Les réglages n'ont pas pu être lus : la base refuse l'accès du site (jeton dérivé de PAYMENT_ENCRYPTION_KEY) ou n'est pas joignable. Vérifiez que cette variable est la même qu'à l'enregistrement des clés, puis réessayez."
  const saved = ['anthropic_key_enc', 'gemini_key_enc', 'deepseek_key_enc', 'openai_key_enc'].some((k) => typeof c[k] === 'string' && c[k])
  if (saved) return "Des clés sont enregistrées mais illisibles : PAYMENT_ENCRYPTION_KEY a changé depuis leur saisie. Saisissez de nouveau la clé dans Paramètres › Assistance IA (elle sera rechiffrée)."
  return "Aucune clé n'est enregistrée dans la base utilisée par ce site. Vérifiez que la clé a bien été enregistrée sur ce site (et non sur un autre environnement), puis réessayez."
}
export async function aiConfigured(): Promise<Provider[]> { const k = await keys(); return PROVIDERS.map((p) => p.id).filter((p) => !!k[p]) }

class Skip extends Error {}
const post = async (url: string, headers: Record<string, string>, body: unknown) => {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(55000) })
  if (!r.ok) { const t = (await r.text().catch(() => '')).slice(0, 300); throw new Skip(`erreur ${r.status}${t ? ' · ' + t.replace(/\s+/g, ' ') : ''}`) }
  return r.json() as Promise<Record<string, unknown>>
}
const withText = (req: AiReq) => req.messages.map((m, i) => (i === req.messages.length - 1 && req.doc?.kind === 'text' ? { ...m, content: `${req.doc.text}\n\n${m.content}` } : m))

async function callClaude(key: string, model: string | null | undefined, req: AiReq): Promise<string> {
  const d = req.doc
  const part = d?.kind === 'pdf' ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: d.base64 } }
    : d?.kind === 'image' ? { type: 'image', source: { type: 'base64', media_type: d.mime, data: d.base64 } } : null
  const msgs = withText(req).map((m, i, a) => (i === a.length - 1 && part ? { role: m.role, content: [part, { type: 'text', text: m.content }] } : m))
  const j = await post('https://api.anthropic.com/v1/messages', { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, { model: model || 'claude-sonnet-5-5', max_tokens: req.maxTokens ?? 2000, system: req.system, messages: msgs }) as { content?: { type: string; text?: string }[] }
  return (j.content ?? []).filter((x) => x.type === 'text').map((x) => x.text).join('\n').trim()
}
async function callGemini(key: string, req: AiReq): Promise<string> {
  const msgs = withText(req)
  const contents = msgs.map((m, i) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [...(i === msgs.length - 1 && (req.doc?.kind === 'pdf' || req.doc?.kind === 'image') ? [{ inlineData: { mimeType: req.doc.kind === 'pdf' ? 'application/pdf' : req.doc.mime, data: req.doc.base64 } }] : []), { text: m.content }] }))
  const j = await post(`https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL || 'gemini-2.5-flash'}:generateContent`, { 'x-goog-api-key': key },
    { systemInstruction: req.system ? { parts: [{ text: req.system }] } : undefined, contents, generationConfig: { maxOutputTokens: req.maxTokens ?? 2000 } }) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
  return (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim()
}
async function callChat(url: string, key: string, model: string, req: AiReq, pdf: boolean): Promise<string> {
  const d = req.doc
  const part = !pdf ? null : d?.kind === 'pdf' ? { type: 'file', file: { filename: d.name || 'document.pdf', file_data: `data:application/pdf;base64,${d.base64}` } }
    : d?.kind === 'image' ? { type: 'image_url', image_url: { url: `data:${d.mime};base64,${d.base64}` } } : null
  const msgs = withText(req).map((m, i, a) => (i === a.length - 1 && part ? { role: m.role, content: [part, { type: 'text', text: m.content }] } : m))
  const j = await post(url, { authorization: `Bearer ${key}` }, { model, max_tokens: req.maxTokens ?? 2000, messages: [...(req.system ? [{ role: 'system', content: req.system }] : []), ...msgs] }) as { choices?: { message?: { content?: string } }[] }
  return (j.choices?.[0]?.message?.content ?? '').trim()
}

/** Appelle les IA dans l'ordre Claude, Gemini, DeepSeek, ChatGPT et passe à la suivante en cas de quota, de clé refusée ou de panne. */
export async function aiComplete(req: AiReq): Promise<AiRes> {
  const k = await keys(); const tried: AiRes['tried'] = []
  for (const { id } of PROVIDERS) {
    const key = k[id]; if (!key) continue
    if ((req.doc?.kind === 'pdf' || req.doc?.kind === 'image') && id === 'deepseek') { tried.push({ provider: id, reason: 'ne lit ni les PDF ni les images' }); continue }
    try {
      const text = id === 'claude' ? await callClaude(key, k.claudeModel, req)
        : id === 'gemini' ? await callGemini(key, req)
        : id === 'deepseek' ? await callChat('https://api.deepseek.com/chat/completions', key, process.env.DEEPSEEK_MODEL || 'deepseek-chat', req, false)
        : await callChat('https://api.openai.com/v1/chat/completions', key, process.env.OPENAI_MODEL || 'gpt-4o-mini', req, true)
      if (text) return { ok: true, text, provider: id, tried, message: '' }
      tried.push({ provider: id, reason: 'réponse vide' })
    } catch (e) { tried.push({ provider: id, reason: e instanceof Skip ? e.message : 'injoignable' }) }
  }
  const any = PROVIDERS.some((p) => k[p.id])
  const why = tried.length ? ` Détail : ${tried.map((t) => `${PROVIDERS.find((x) => x.id === t.provider)?.label} (${t.reason.slice(0, 140)})`).join(' ; ')}.` : ''
  return { ok: false, text: '', tried, message: !any ? `Aucune IA n'est activée. ${await aiWhyNone()}` : any ? `Aucune IA n'a pu répondre.${why} Réessayez ou vérifiez les clés dans Paramètres › Assistance IA.` : "Aucune IA n'est activée : la direction doit saisir au moins une clé dans Paramètres › Assistance IA." }
}

/** Extrait le premier tableau ou objet JSON d'une réponse. */
export function parseJson<T>(text: string, kind: 'array' | 'object' = 'array'): T | null {
  const m = text.match(kind === 'array' ? /\[[\s\S]*\]/ : /\{[\s\S]*\}/)
  try { return m ? JSON.parse(m[0]) as T : null } catch { return null }
}
