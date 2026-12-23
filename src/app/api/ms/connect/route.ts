import { randomBytes } from 'crypto'
import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { getAccess } from '@/lib/access'
import { msAuthUrl, msConfigured } from '@/lib/ms'
import { SITE_URL, ADMIN_URL } from '@/lib/site'

export const dynamic = 'force-dynamic'
export async function GET() {
  const a = await getAccess()
  if (!a) return NextResponse.redirect(`${ADMIN_URL}/equipe/login`)
  if (!msConfigured()) return NextResponse.redirect(`${ADMIN_URL}/equipe/importer?ms=non-configure`)
  const state = randomBytes(24).toString('hex')
  ;(await cookies()).set('ms_state', state, { httpOnly: true, secure: true, sameSite: 'lax', path: '/api/ms', maxAge: 600 })
  return NextResponse.redirect(msAuthUrl(state))
}
