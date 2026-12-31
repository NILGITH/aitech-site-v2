'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@supabase/supabase-js'
import { sessionClient } from '@/lib/supabase'
import { can, getAccess } from '@/lib/access'
import { CATS, PERIODS } from '@/lib/subscriptions'
import { pingDirection } from '@/lib/direction'
import { fcfa } from '@/lib/notify'

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
const num = (f: FormData, k: string) => { const n = Number(str(f, k).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0 }
const date = (f: FormData, k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(str(f, k)) ? str(f, k) : null)
const BASE = '/admin/abonnements'
const done = (f: FormData, msg: string, err = false): never => {
  const b = str(f, 'back'); const to = b.startsWith(BASE) ? b : BASE
  revalidatePath(BASE); revalidatePath('/equipe')
  redirect(`${to}${to.includes('?') ? '&' : '?'}${err ? 'err' : 'ok'}=${encodeURIComponent(msg)}`)
}
async function need(perm = 'compta.abonnements.ecrire') {
  const a = await getAccess()
  if (!a) redirect('/admin/login')
  if (!can(a, perm)) redirect(`/admin?refus=${perm}`)
  const db = await sessionClient()
  if (!db) redirect('/admin/login')
  return { a, db }
}
function fields(f: FormData) {
  const cat = str(f, 'category'), per = str(f, 'period'), cur = str(f, 'currency')
  return {
    name: str(f, 'name').slice(0, 120), category: cat in CATS ? cat : 'autre', provider: str(f, 'provider').slice(0, 120) || null, reference: str(f, 'reference').slice(0, 120) || null, client_name: str(f, 'client_name').slice(0, 160) || null,
    amount: Math.max(0, num(f, 'amount')), currency: ['FCFA', 'EUR', 'USD'].includes(cur) ? cur : 'FCFA', period: per in PERIODS ? per : 'annuel', next_due: date(f, 'next_due'),
    auto_renew: f.get('auto_renew') === 'on', payment_method: str(f, 'payment_method').slice(0, 80) || null, owner_id: str(f, 'owner_id') || null,
    notes: str(f, 'notes').slice(0, 1000) || null,
  }
}

export async function saveSubscription(f: FormData) {
  const { db } = await need()
  const v = fields(f)
  if (v.name.length < 2) done(f, 'Indiquez le nom de l’abonnement.', true)
  if (!v.next_due) done(f, 'Indiquez la prochaine échéance.', true)
  const id = str(f, 'id')
  const { error } = id ? await db.from('subscriptions').update({ ...v, updated_at: new Date().toISOString() }).eq('id', id) : await db.from('subscriptions').insert(v)
  if (error) done(f, 'Enregistrement impossible : vérifiez les champs (la migration 0036 doit être appliquée).', true)
  done(f, id ? 'Abonnement modifié.' : 'Abonnement ajouté. Les rappels partent automatiquement avant chaque échéance.')
}

/** Enregistre un paiement : l'échéance avance d'une période. Option : l'inscrire aussi dans les dépenses de la comptabilité. */
export async function paySubscription(f: FormData) {
  const { a, db } = await need()
  const id = str(f, 'id')
  const { data: s } = await db.from('subscriptions').select('name, provider, amount, currency, category').eq('id', id).maybeSingle()
  if (!s) done(f, 'Abonnement introuvable.', true)
  const amount = num(f, 'amount') || Number(s!.amount)
  const paid = date(f, 'paid_on') ?? new Date().toISOString().slice(0, 10)
  const { data: next, error } = await db.rpc('subscription_pay', { p_id: id, p_paid_on: paid, p_amount: amount, p_method: str(f, 'method'), p_ref: str(f, 'reference'), p_note: str(f, 'note') })
  if (error) done(f, 'Le paiement n’a pas pu être enregistré.', true)
  let extra = ''
  if (f.get('expense') === 'on') {
    if (s!.currency !== 'FCFA') extra = ' (non ajouté aux dépenses : montant en devise étrangère)'
    else {
      const { error: e2 } = await db.from('acc_expenses').insert({ spent_on: paid, category: 'abonnement', beneficiary: s!.provider || s!.name, description: `Abonnement : ${s!.name}`, amount: Math.round(amount), account_id: str(f, 'account_id') || null, status: 'paye', created_by: a.user_id })
      extra = e2 ? ' (mais l’inscription dans les dépenses a échoué)' : ' et inscrit dans les dépenses'
    }
  }
  await pingDirection(a, db, `a payé l'abonnement « ${s!.name} » : ${s!.currency === 'FCFA' ? fcfa(Math.round(amount)) : `${amount} ${s!.currency}`}${f.get('expense') === 'on' && s!.currency === 'FCFA' ? ' (inscrit dans les dépenses)' : ''}.`, 'compta_abonnement', '/admin/abonnements')
  done(f, `Paiement enregistré${extra}. Prochaine échéance : ${new Date(String(next)).toLocaleDateString('fr-FR')}.`)
}

export async function setSubscriptionStatus(f: FormData) {
  const { db } = await need()
  const st = str(f, 'status')
  if (!['actif', 'suspendu', 'resilie'].includes(st)) done(f, 'Statut invalide.', true)
  await db.from('subscriptions').update({ status: st, updated_at: new Date().toISOString() }).eq('id', str(f, 'id'))
  done(f, st === 'actif' ? 'Abonnement réactivé.' : st === 'suspendu' ? 'Abonnement suspendu : plus de rappels.' : 'Abonnement résilié : plus de rappels.')
}

/** Suppression définitive : demande le mot de passe de la session. */
export async function deleteSubscription(f: FormData) {
  const { a, db } = await need('compta.abonnements.supprimer')
  const password = String(f.get('password') ?? '')
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!password || !url || !anon || !a.email) done(f, 'Saisissez votre mot de passe pour confirmer la suppression.', true)
  const c = createClient(url!, anon!, { auth: { persistSession: false, autoRefreshToken: false } })
  const { error } = await c.auth.signInWithPassword({ email: a.email, password })
  if (error) done(f, 'Mot de passe incorrect : rien n’a été supprimé.', true)
  await db.from('subscriptions').delete().eq('id', str(f, 'id'))
  done(f, 'Abonnement supprimé avec son historique.')
}
