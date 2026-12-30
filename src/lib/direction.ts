import 'server-only'
import { after } from 'next/server'
import { loadConfig, sendEmail, sendWhatsApp } from './notify'
import { SITE_URL } from './site'
import type { sessionClient } from './supabase'

type DB = NonNullable<Awaited<ReturnType<typeof sessionClient>>>
export type Contact = { user_id?: string; name: string | null; email: string | null; phone: string | null }

/** Alerte de comptabilité : e-mail et WhatsApp au DG et au DAF uniquement (sauf la personne qui agit). Ne fait jamais échouer l'action. */
export async function pingDirection(a: { user_id: string; full_name: string | null; email: string }, db: DB, text: string, event: string, link = '/admin/compta') {
  try {
    const { data } = await db.rpc('direction_contacts')
    const targets = (Array.isArray(data) ? data as Contact[] : []).filter((c) => c.user_id !== a.user_id && (c.email || c.phone))
    if (!targets.length) return
    const who = a.full_name || a.email
    after(async () => {
      const c = await loadConfig()
      if (!c) return
      for (const t of targets) {
        if (t.email) await sendEmail(c, t.email, `Comptabilité : ${text.slice(0, 80)}`, 'Alerte comptabilité', [`${who} ${text}`], event, { label: 'Ouvrir la comptabilité', url: `${SITE_URL}${link}` })
        if (t.phone) await sendWhatsApp(c, t.phone, t.name || 'direction', `Comptabilité · ${who} : ${text}`, event)
      }
    })
  } catch { /* notification facultative */ }
}
