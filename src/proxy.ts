import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

/**
 * Sépare l'administration du site public.
 * - Adresse d'administration (NEXT_PUBLIC_ADMIN_URL) : /admin, /equipe et les routes /api. Le reste renvoie vers le site public.
 * - Adresse publique : /admin et /equipe renvoient vers l'adresse d'administration.
 * Sans NEXT_PUBLIC_ADMIN_URL ou NEXT_PUBLIC_SITE_URL, rien ne change.
 */
const host = (u?: string) => {
  try { return u ? new URL(u).host : '' } catch { return '' }
}

export function proxy(req: NextRequest) {
  const adminUrl = (process.env.NEXT_PUBLIC_ADMIN_URL ?? '').replace(/\/$/, '')
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? '').replace(/\/$/, '')
  const adminHost = host(adminUrl)
  if (!adminHost || !siteUrl || adminHost === host(siteUrl)) return NextResponse.next()

  const { pathname, search } = req.nextUrl
  const here = (req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? '').split(',')[0].trim()
  const isStaff = /^\/(admin|equipe)(\/|$)/.test(pathname)

  if (here === adminHost) {
    if (pathname === '/') return NextResponse.redirect(`${adminUrl}/admin/login`, 307)
    if (!isStaff && !pathname.startsWith('/api/')) return NextResponse.redirect(`${siteUrl}${pathname}${search}`, 307)
    return NextResponse.next()
  }
  if (isStaff) return NextResponse.redirect(`${adminUrl}${pathname}${search}`, 307)
  return NextResponse.next()
}

export const config = {
  // Exclut les fichiers internes et statiques de Next.js.
  matcher: ['/((?!_next/|images/|favicon.ico|icon.png|apple-icon.png|opengraph-image|twitter-image).*)'],
}
