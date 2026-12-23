import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { getAccess } from '@/lib/access'
import { msExchange, msMe } from '@/lib/ms'
import { accessToken, encrypt, encryptionReady } from '@/lib/payment'
import { publicClient } from '@/lib/supabase'
import { SITE_URL, ADMIN_URL } from '@/lib/site'

export const dynamic = 'force-dynamic'
export async function GET(req: NextRequest) {
  const back = (s: string) => NextResponse.redirect(`${ADMIN_URL}/equipe/importer?ms=${s}`)
  const a = await getAccess()
  if (!a) return NextResponse.redirect(`${ADMIN_URL}/equipe/login`)
  const jar = await cookies()
  const state = jar.get('ms_state')?.value; jar.delete({ name: 'ms_state', path: '/api/ms' })
  const p = req.nextUrl.searchParams
  if (!state || p.get('state') !== state) return back('refuse')
  const code = p.get('code'); if (!code) return back('refuse')
  const t = await msExchange(code); if (!t?.refresh) return back('echec')
  const email = await msMe(t.access); if (!email) return back('echec')
  const token = accessToken(), db = publicClient()
  if (!token || !db || !encryptionReady()) return back('echec')
  const { error } = await db.rpc('mail_account_save_ms', { p_token: token, p_user: a.user_id, p_email: email, p_refresh: encrypt(t.refresh) })
  return back(error ? 'echec' : 'ok')
}
