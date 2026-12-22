'use server'
import { after } from 'next/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { sessionClient } from '@/lib/supabase'
import { can, getAccess } from '@/lib/access'
import { loadConfig, sendWhatsApp } from '@/lib/notify'
import { parseDeliveryItems, parseOrderItems, orderTotal } from '@/lib/logistics'

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
const date = (f: FormData, k: string) => /^\d{4}-\d{2}-\d{2}$/.test(str(f, k)) ? str(f, k) : null
const uuid = (f: FormData, k: string) => /^[0-9a-f-]{36}$/.test(str(f, k)) ? str(f, k) : null
const TAB = '/admin/compta?tab=logistique'
const fcfa = (n: number) => `${new Intl.NumberFormat('fr-FR').format(Math.round(n)).replace(/[\u202f\u00a0]/g, ' ')} FCFA`

async function need(perm: string) {
  const a = await getAccess()
  if (!a) redirect('/admin/login')
  if (!can(a, perm)) redirect(`/admin?refus=${perm}`)
  const db = await sessionClient()
  if (!db) redirect('/admin/login')
  return { a, db }
}
const done = (msg: string, err = false): never => {
  revalidatePath('/admin/compta')
  redirect(`${TAB}&${err ? 'err' : 'ok'}=${encodeURIComponent(msg)}`)
}
const missing = (e: { message?: string; code?: string } | null) => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|schema cache/i.test(e.message ?? ''))
const NOT_READY = 'Cette fonction n’est pas encore activée sur cette base : la migration 0066 doit d’abord être appliquée.'

async function ping(a: { user_id: string; full_name: string | null; email: string }, db: NonNullable<Awaited<ReturnType<typeof sessionClient>>>, text: string, event: string) {
  try {
    const { data } = await db.rpc('compta_notify_contacts')
    const targets = (Array.isArray(data) ? data as { user_id: string; name: string | null; phone: string | null }[] : []).filter((c) => c.phone && c.user_id !== a.user_id)
    if (!targets.length) return
    const who = a.full_name || a.email
    after(async () => {
      const c = await loadConfig()
      if (!c) return
      for (const t of targets) await sendWhatsApp(c, t.phone!, t.name || 'équipe', `Comptabilité · ${who} : ${text}`, event)
    })
  } catch { /* notification facultative */ }
}

/** Bordereau de livraison (vente et livraison de matériel). */
export async function saveDeliveryNote(f: FormData) {
  const { a, db } = await need('compta.compta.ecrire')
  const client = str(f, 'client_name')
  const items = parseDeliveryItems(str(f, 'items'))
  if (!client) done('Indiquez le client à livrer.', true)
  if (!items.length) done('Ajoutez au moins un article livré (une ligne par article).', true)
  const status = str(f, 'status') === 'livre' ? 'livre' : 'brouillon'
  for (let k = 0; k < 4; k++) {
    const { data: num, error: e1 } = await db.rpc('acc_next_doc_number', { p_kind: 'bl' })
    if (e1) done(missing(e1) || /function/i.test(e1.message) ? NOT_READY : 'Numérotation impossible.', true)
    const { data, error } = await db.from('acc_delivery_notes').insert({
      number: num as string, invoice_id: uuid(f, 'invoice_id'), quote_id: uuid(f, 'quote_id'), client_name: client, client_phone: str(f, 'client_phone') || null,
      delivery_address: str(f, 'delivery_address') || null, delivered_on: date(f, 'delivered_on') ?? new Date().toISOString().slice(0, 10),
      items, status, receiver_name: str(f, 'receiver_name') || null, notes: str(f, 'notes') || null, created_by: a.user_id,
    }).select('id, number').maybeSingle()
    if (error?.code === '23505') continue
    if (missing(error)) done(NOT_READY, true)
    if (error || !data) done('Bordereau non enregistré.', true)
    await ping(a, db, `a créé le bordereau de livraison ${data!.number} pour ${client} (${items.length} article${items.length > 1 ? 's' : ''}).`, 'compta_livraison')
    done(`Bordereau ${data!.number} créé.`)
  }
  done('Numérotation en conflit, réessayez.', true)
}
export async function updateDeliveryStatus(f: FormData) {
  const { a, db } = await need('compta.compta.ecrire')
  const status = str(f, 'status') === 'livre' ? 'livre' : 'brouillon'
  const { data } = await db.from('acc_delivery_notes').update({ status, receiver_name: str(f, 'receiver_name') || null }).eq('id', str(f, 'id')).select('number, client_name').maybeSingle()
  if (data) await ping(a, db, `a marqué le bordereau ${data.number} (${data.client_name}) comme ${status === 'livre' ? 'LIVRÉ' : 'brouillon'}.`, 'compta_livraison')
  done('Bordereau mis à jour.')
}
export async function deleteDeliveryNote(f: FormData) {
  const { a, db } = await need('compta.compta.supprimer')
  const { data } = await db.from('acc_delivery_notes').select('number, client_name').eq('id', str(f, 'id')).maybeSingle()
  await db.from('acc_delivery_notes').delete().eq('id', str(f, 'id'))
  if (data) await ping(a, db, `a SUPPRIMÉ le bordereau ${data.number} (${data.client_name}).`, 'compta_livraison')
  done('Bordereau supprimé.')
}

/** Bon de commande (acquisition de matériel auprès d'un fournisseur). */
export async function savePurchaseOrder(f: FormData) {
  const { a, db } = await need('compta.compta.ecrire')
  const supplier = str(f, 'supplier_name')
  const items = parseOrderItems(str(f, 'items'))
  if (!supplier) done('Indiquez le fournisseur.', true)
  if (!items.length) done('Ajoutez au moins un article commandé (une ligne par article).', true)
  const status = ['brouillon', 'commande', 'recu', 'annule'].includes(str(f, 'status')) ? str(f, 'status') : 'brouillon'
  for (let k = 0; k < 4; k++) {
    const { data: num, error: e1 } = await db.rpc('acc_next_doc_number', { p_kind: 'bc' })
    if (e1) done(missing(e1) || /function/i.test(e1.message) ? NOT_READY : 'Numérotation impossible.', true)
    const { data, error } = await db.from('acc_purchase_orders').insert({
      number: num as string, expense_id: uuid(f, 'expense_id'), supplier_name: supplier, supplier_contact: str(f, 'supplier_contact') || null,
      ordered_on: date(f, 'ordered_on') ?? new Date().toISOString().slice(0, 10), expected_on: date(f, 'expected_on'),
      delivery_place: str(f, 'delivery_place') || null, items, status, notes: str(f, 'notes') || null, created_by: a.user_id,
    }).select('id, number').maybeSingle()
    if (error?.code === '23505') continue
    if (missing(error)) done(NOT_READY, true)
    if (error || !data) done('Bon de commande non enregistré.', true)
    await ping(a, db, `a créé le bon de commande ${data!.number} chez ${supplier} pour ${fcfa(orderTotal(items))}.`, 'compta_commande')
    done(`Bon de commande ${data!.number} créé.`)
  }
  done('Numérotation en conflit, réessayez.', true)
}
export async function updatePurchaseStatus(f: FormData) {
  const { a, db } = await need('compta.compta.ecrire')
  const status = ['brouillon', 'commande', 'recu', 'annule'].includes(str(f, 'status')) ? str(f, 'status') : 'brouillon'
  const labels: Record<string, string> = { brouillon: 'brouillon', commande: 'COMMANDÉ', recu: 'REÇU', annule: 'ANNULÉ' }
  const { data } = await db.from('acc_purchase_orders').update({ status }).eq('id', str(f, 'id')).select('number, supplier_name').maybeSingle()
  if (data) await ping(a, db, `a passé le bon de commande ${data.number} (${data.supplier_name}) à « ${labels[status]} ».`, 'compta_commande')
  done('Bon de commande mis à jour.')
}
export async function deletePurchaseOrder(f: FormData) {
  const { a, db } = await need('compta.compta.supprimer')
  const { data } = await db.from('acc_purchase_orders').select('number, supplier_name').eq('id', str(f, 'id')).maybeSingle()
  await db.from('acc_purchase_orders').delete().eq('id', str(f, 'id'))
  if (data) await ping(a, db, `a SUPPRIMÉ le bon de commande ${data.number} (${data.supplier_name}).`, 'compta_commande')
  done('Bon de commande supprimé.')
}
