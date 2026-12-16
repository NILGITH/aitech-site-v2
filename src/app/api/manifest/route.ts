import { rpc, type Brand } from '@/lib/infra'

export const dynamic = 'force-dynamic'

/** Manifeste d'installation : « bo » (backoffice), « assistance » (particuliers) ou le lien d'une entreprise. */
export async function GET(req: Request) {
  const app = new URL(req.url).searchParams.get('app') ?? 'assistance'
  const icons = [
    { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ]
  let m: Record<string, unknown>
  if (app === 'bo') m = { id: '/admin', name: 'AITECH Backoffice', short_name: 'AITECH BO', start_url: '/admin', scope: '/admin', theme_color: '#0B2545', background_color: '#0B2545' }
  else if (app === 'equipe') m = { id: '/equipe', name: 'AITECH Mon espace', short_name: 'Mon espace', start_url: '/equipe', scope: '/equipe', theme_color: '#0B2545', background_color: '#0B2545' }
  else {
    let name = 'Assistance AITECH', start = '/assistance', color = '#318CF7'
    if (/^[a-z0-9][a-z0-9-]{1,60}$/.test(app) && app !== 'assistance') {
      const b = await rpc<Brand>('infra_client_brand', { p_slug: app })
      if (!b) return new Response('Introuvable', { status: 404 })
      name = `Assistance ${b.name}`; start = `/assistance/${app}`
      if (b.accent && /^#[0-9a-fA-F]{6}$/.test(b.accent)) color = b.accent
    }
    m = { id: start, name, short_name: name.length > 14 ? 'Assistance' : name, start_url: start, scope: '/assistance', theme_color: color, background_color: '#EEF2F7' }
  }
  return new Response(JSON.stringify({ ...m, display: 'standalone', lang: 'fr', icons }), { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-store' } })
}
