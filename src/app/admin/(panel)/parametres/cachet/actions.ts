'use server'
import { revalidatePath } from 'next/cache'
import { can, getAccess } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'

export async function saveStamp(_: { ok: boolean; message: string }, f: FormData) {
  const a = await getAccess()
  if (!a || !can(a, 'parametres.cachet')) return { ok: false, message: 'Action non autorisée.' }
  const url = String(f.get('url') ?? '').trim()
  if (url && !/^https:\/\//.test(url)) return { ok: false, message: 'Adresse d’image invalide.' }
  const db = await sessionClient()
  if (!db) return { ok: false, message: 'Base de données indisponible.' }
  const { error } = await db.from('doc_settings').upsert({ key: 'stamp', value: { url }, updated_at: new Date().toISOString() })
  if (error) return { ok: false, message: 'Le cachet n’a pas pu être enregistré.' }
  revalidatePath('/admin/parametres/cachet')
  return { ok: true, message: url ? 'Cachet enregistré : il apparaît sur les prochains aperçus de documents.' : 'Cachet retiré.' }
}

export async function saveSignature(_: { ok: boolean; message: string }, f: FormData) {
  const a = await getAccess()
  if (!a || !can(a, 'parametres.cachet')) return { ok: false, message: 'Action non autorisée.' }
  const url = String(f.get('url') ?? '').trim()
  if (url && !/^https:\/\//.test(url)) return { ok: false, message: 'Adresse d’image invalide.' }
  const name = String(f.get('name') ?? '').trim().slice(0, 80)
  const title = String(f.get('title') ?? '').trim().slice(0, 80)
  const db = await sessionClient()
  if (!db) return { ok: false, message: 'Base de données indisponible.' }
  const { error } = await db.from('doc_settings').upsert({ key: 'signature', value: { url, name, title }, updated_at: new Date().toISOString() })
  if (error) return { ok: false, message: 'La signature n’a pas pu être enregistrée.' }
  revalidatePath('/admin/parametres/cachet')
  return { ok: true, message: 'Signature enregistrée : elle apparaît sur les courriers validés.' }
}

export async function saveMailSignature(_: { ok: boolean; message: string }, f: FormData) {
  const a = await getAccess()
  if (!a || !can(a, 'parametres.cachet')) return { ok: false, message: 'Action non autorisée.' }
  const url = String(f.get('url') ?? '').trim()
  if (url && !/^https:\/\//.test(url)) return { ok: false, message: 'Adresse d’image invalide.' }
  const db = await sessionClient()
  if (!db) return { ok: false, message: 'Base de données indisponible.' }
  const { error } = await db.from('doc_settings').upsert({ key: 'mail_signature', value: { url }, updated_at: new Date().toISOString() })
  if (error) return { ok: false, message: 'La signature n’a pas pu être enregistrée.' }
  revalidatePath('/admin/parametres/cachet'); revalidatePath('/admin/crm/mails')
  return { ok: true, message: url ? 'Signature enregistrée : elle s’affichera à la fin des e-mails de prospection envoyés.' : 'Signature retirée des e-mails de prospection.' }
}
