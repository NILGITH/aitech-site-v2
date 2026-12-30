'use server'
import { str } from '@/lib/action-helpers'
import { publicClient } from '@/lib/supabase'
import { accessToken, activeKeys, verifyTransaction } from '@/lib/payment'
import { fcfa, notify, payLink } from '@/lib/notify'
import { allow, TOO_MANY } from '@/lib/ratelimit'
import { cart as cartSchema, cartQuoteForm, enrollForm, eventForm, firstError, formObject, lookupForm, orderForm, quoteForm } from '@/lib/validate'

const HOUR = 3_600_000, MIN = 60_000

export type Installment = { amount: number; due: string }
export type PlanOption = { n: number; plan: Installment[] }
export type Pay = {
  kind: 'order' | 'training' | 'event'; reference: string; amount: number; key: string; sandbox: boolean; name: string; email: string; phone: string
  total: number; paid: number; remaining: number; plan: Installment[] | null; options: PlanOption[]
}
type Options = { total: number; paid: number; remaining: number; next: number | null; plan: Installment[] | null; options: PlanOption[] }
export type FormState = { ok: boolean; message: string; pay?: Pay }
const NOT_READY = "La base de données n'est pas encore connectée : votre demande n'a pas pu être enregistrée. Appelez-nous ou écrivez-nous directement."

/** Anti-spam : champ piège rempli (robot) ou formulaire renvoyé en moins de 3 secondes. */
function spam(f: FormData): FormState | null {
  if (str(f, 'website')) return { ok: true, message: 'Votre demande est bien enregistrée.' }
  const opened = Number(str(f, '_t'))
  if (!opened || Date.now() - opened < 3000 || Date.now() - opened > 1000 * 60 * 60 * 12) {
    return { ok: false, message: 'Envoi trop rapide ou formulaire expiré. Patientez quelques secondes puis renvoyez le formulaire.' }
  }
  return null
}
/** Prépare le paiement Kkiapay d'une référence si le paiement en ligne est activé. */
async function payFor(kind: Pay['kind'], reference: string, name: string, email: string, phone: string): Promise<Pay | undefined> {
  const db = publicClient()
  if (!db) return undefined
  const [{ data: cfg }, { data: opt }] = await Promise.all([db.rpc('payment_public_config'), db.rpc('payment_options', { p_kind: kind, p_reference: reference })])
  const c = cfg as { enabled: boolean; sandbox?: boolean; key?: string } | null
  const o = opt as Options | null
  if (!c?.enabled || !c.key || !o?.next || o.next <= 0) return undefined
  return { kind, reference, amount: o.next, key: c.key, sandbox: !!c.sandbox, name, email, phone, total: o.total, paid: o.paid, remaining: o.remaining, plan: o.plan, options: o.options ?? [] }
}

const KIND_LABEL: Record<Pay['kind'], string> = { order: 'Commande', training: 'Inscription à la formation', event: "Inscription à l'événement" }

/** Après une commande ou une inscription : prépare le paiement et prévient le client et l'équipe. */
async function created(kind: Pay['kind'], reference: string, what: string, c: { name: string; email: string; phone: string }, details: string[]) {
  const pay = await payFor(kind, reference, c.name, c.email, c.phone)
  const db = publicClient()
  const total = pay?.total ?? (db ? Number((await db.rpc('payment_options', { p_kind: kind, p_reference: reference })).data?.total ?? 0) : 0)
  const amountLine = total > 0 ? `Montant : ${fcfa(total)}.` : 'Participation gratuite.'
  notify({
    event: `${kind}_created`,
    client: {
      ...c, subject: `${KIND_LABEL[kind]} ${reference} enregistrée`, title: `${KIND_LABEL[kind]} enregistrée`,
      lines: [`Nous avons bien reçu votre ${kind === 'order' ? 'commande' : 'inscription'} : ${what}.`, `Référence : ${reference}.`, amountLine, ...(total > 0 ? ['Vous pouvez régler en ligne par Mobile Money ou carte bancaire, en une ou plusieurs fois selon les conditions proposées.'] : ['Notre équipe vous confirme votre place très vite.'])],
      cta: total > 0 ? { label: 'Payer en ligne', url: payLink(reference) } : undefined,
    },
    admin: { subject: `${KIND_LABEL[kind]} ${reference}`, lines: [`${c.name} · ${c.email} · ${c.phone}`, what, amountLine, ...details] },
  })
  return pay
}
const PAY_NOW = 'Réglez maintenant en ligne pour la confirmer (Mobile Money ou carte bancaire), ou plus tard depuis la page « Payer en ligne » avec cette référence.'

const LIMIT = 'Vous avez déjà envoyé plusieurs demandes. Réessayez dans une heure ou appelez-nous.'

export async function recordVote(challenge: string) {
  if (typeof challenge !== 'string' || !challenge.trim() || challenge.length > 120) return
  if (!(await allow('vote', 10, MIN))) return
  const db = publicClient()
  if (!db) return
  await db.from('poll_votes').insert({ challenge: challenge.trim() })
}

export async function submitQuote(_: FormState, f: FormData): Promise<FormState> {
  const blocked = spam(f)
  if (blocked) return blocked
  if (!(await allow('quote', 8, HOUR))) return { ok: false, message: TOO_MANY }
  const name = str(f, 'name'), email = str(f, 'email'), message = str(f, 'message')
  if (!name || !email || !message) return { ok: false, message: 'Merci de renseigner votre nom, votre e-mail et votre message.' }
  const checked = quoteForm.safeParse(formObject(f))
  if (!checked.success) return { ok: false, message: firstError(checked)! }
  const clientType = str(f, 'client_type') === 'particulier' ? 'particulier' : 'entreprise'
  const company = clientType === 'entreprise' ? str(f, 'company').slice(0, 160) : ''
  if (clientType === 'entreprise' && !company) return { ok: false, message: "Merci d'indiquer le nom de votre entreprise ou organisation." }
  const db = publicClient()
  if (!db) return { ok: false, message: NOT_READY }
  // Le sujet est choisi parmi les services publiés : le titre est relu dans la base, pas pris tel quel du navigateur.
  const slug = str(f, 'service')
  let service: string | null = null
  let prestations: string[] = []
  if (slug && slug !== 'autre') {
    const { data: sv } = await db.from('services').select('title, features').eq('slug', slug).eq('published', true).maybeSingle()
    if (sv) {
      service = sv.title
      const allowed = new Set<string>(sv.features ?? [])
      prestations = f.getAll('prestations').map(String).filter((p) => allowed.has(p))
    }
  }
  const subject = service || str(f, 'subject_other').slice(0, 120) || str(f, 'subject').slice(0, 120) || null
  const { error } = await db.from('quote_requests').insert({
    name, email, message, phone: str(f, 'phone') || null, company: company || null,
    subject, challenge: str(f, 'challenge') || null, client_type: clientType, service, prestations: prestations.length ? prestations : null,
  })
  if (error?.message?.includes('rate_limit')) return { ok: false, message: LIMIT }
  if (error) return { ok: false, message: "L'envoi a échoué. Réessayez dans un instant ou appelez-nous." }
  notify({
    event: 'quote_created',
    client: { name, email, subject: 'Votre demande a bien été reçue', title: 'Merci pour votre demande', lines: ['Nous avons bien reçu votre demande et revenons vers vous sous 24 h ouvrées avec un devis.', subject ? `Sujet : ${subject}` : '', prestations.length ? `Prestations : ${prestations.join(', ')}` : ''].filter(Boolean) },
    admin: { subject: `Nouvelle demande de devis : ${company || name}`, lines: [`${name}${company ? ` (${company})` : ' (particulier)'} · ${email}${str(f, 'phone') ? ` · ${str(f, 'phone')}` : ''}`, subject ?? '', prestations.length ? `Prestations : ${prestations.join(', ')}` : '', message.slice(0, 600)].filter(Boolean) },
  })
  return { ok: true, message: 'Votre demande est bien enregistrée. Nous vous répondons sous 24h.' }
}

export async function createOrder(_: FormState, f: FormData): Promise<FormState> {
  const blocked = spam(f)
  if (blocked) return blocked
  if (!(await allow('order', 10, HOUR))) return { ok: false, message: TOO_MANY }
  const name = str(f, 'name'), email = str(f, 'email'), phone = str(f, 'phone')
  let cart: Record<string, number> = {}
  try { cart = JSON.parse(str(f, 'cart') || '{}') } catch { /* panier illisible */ }
  const slugs = Object.keys(cart).filter((s) => cart[s] > 0)
  if (slugs.length === 0) return { ok: false, message: 'Votre panier est vide.' }
  if (!name || !email || !phone) return { ok: false, message: 'Merci de renseigner votre nom, votre e-mail et votre téléphone.' }
  const okCart = cartSchema.safeParse(Object.fromEntries(slugs.map((k) => [k, cart[k]])))
  if (!okCart.success) return { ok: false, message: 'Votre panier contient des articles ou des quantités non valides.' }
  const okForm = orderForm.safeParse({ name, email, phone })
  if (!okForm.success) return { ok: false, message: firstError(okForm)! }
  const db = publicClient()
  if (!db) return { ok: false, message: NOT_READY }
  // Les prix sont relus dans la base par place_order : le navigateur n'envoie que les quantités.
  const quantities = Object.fromEntries(slugs.map((k) => [k, String(Math.floor(cart[k]))]))
  const { data: reference, error } = await db.rpc('place_order', { p_name: name, p_email: email, p_phone: phone, p_cart: quantities })
  if (error?.message?.includes('rate_limit')) return { ok: false, message: LIMIT }
  if (error?.message?.includes('empty_cart')) return { ok: false, message: 'Ces produits ne sont plus disponibles.' }
  if (error || !reference) return { ok: false, message: "La commande n'a pas pu être enregistrée. Réessayez dans un instant." }
  const pay = await created('order', String(reference), `${slugs.length} article${slugs.length > 1 ? 's' : ''} de la boutique`, { name, email, phone }, slugs.map((s) => `${cart[s]} × ${s}`))
  if (pay) return { ok: true, message: `Commande ${reference} enregistrée. ${PAY_NOW}`, pay }
  return { ok: true, message: `Commande ${reference} enregistrée. Nous vous contactons pour le règlement.` }
}

/** Panier → demande de devis : les produits et quantités sont relus dans la base, le client n'envoie que son panier. */
export async function submitCartQuote(_: FormState, f: FormData): Promise<FormState> {
  const blocked = spam(f)
  if (blocked) return blocked
  if (!(await allow('cartquote', 8, HOUR))) return { ok: false, message: TOO_MANY }
  const name = str(f, 'name'), email = str(f, 'email'), phone = str(f, 'phone'), company = str(f, 'company').slice(0, 160), note = str(f, 'note').slice(0, 1000)
  let cart: Record<string, number> = {}
  try { cart = JSON.parse(str(f, 'cart') || '{}') } catch { /* panier illisible */ }
  const slugs = Object.keys(cart).filter((s) => cart[s] > 0).slice(0, 40)
  if (slugs.length === 0) return { ok: false, message: 'Votre panier est vide.' }
  if (!name || !email || !phone) return { ok: false, message: 'Merci de renseigner votre nom, votre e-mail et votre téléphone.' }
  const okForm = cartQuoteForm.safeParse({ name, email, phone, company, note })
  if (!okForm.success) return { ok: false, message: firstError(okForm)! }
  const db = publicClient()
  if (!db) return { ok: false, message: NOT_READY }
  const { data: prods } = await db.from('products').select('slug, name, price_xof, discount_percent, discount_ends').in('slug', slugs).eq('active', true)
  if (!prods || prods.length === 0) return { ok: false, message: 'Ces produits ne sont plus disponibles.' }
  const { priceOf } = await import('@/lib/format')
  let total = 0
  const lines = prods.map((p) => {
    const q = Math.min(20, Math.max(1, Math.floor(cart[p.slug])))
    const unit = priceOf(p)
    total += unit * q
    return `${q} × ${p.name} — ${fcfa(unit)} l'unité`
  })
  const message = [`Demande de devis depuis le panier de la boutique :`, ...lines, `Total indicatif : ${fcfa(total)}`, note ? `Précisions du client : ${note}` : ''].filter(Boolean).join('\n')
  const { error } = await db.from('quote_requests').insert({
    name, email, phone, message, company: company || null, subject: 'Devis boutique', client_type: company ? 'entreprise' : 'particulier',
  })
  if (error?.message?.includes('rate_limit')) return { ok: false, message: LIMIT }
  if (error) return { ok: false, message: "L'envoi a échoué. Réessayez dans un instant ou appelez-nous." }
  notify({
    event: 'quote_created',
    client: { name, email, subject: 'Votre demande de devis a bien été reçue', title: 'Merci pour votre demande', lines: ['Nous avons bien reçu votre demande de devis et revenons vers vous sous 24 h ouvrées.', ...lines, `Total indicatif : ${fcfa(total)}`] },
    admin: { subject: `Demande de devis (panier boutique) : ${company || name}`, lines: [`${name}${company ? ` (${company})` : ' (particulier)'} · ${email} · ${phone}`, ...lines, `Total indicatif : ${fcfa(total)}`, note].filter(Boolean) },
  })
  return { ok: true, message: 'Votre demande de devis est enregistrée. Nous vous répondons sous 24 h ouvrées.' }
}

export async function enrollTraining(_: FormState, f: FormData): Promise<FormState> {
  const blocked = spam(f)
  if (blocked) return blocked
  if (!(await allow('enroll', 10, HOUR))) return { ok: false, message: TOO_MANY }
  const name = str(f, 'name'), email = str(f, 'email'), phone = str(f, 'phone')
  if (!name || !email || !phone) return { ok: false, message: 'Merci de renseigner votre nom, votre e-mail et votre téléphone.' }
  const checked = enrollForm.safeParse(formObject(f))
  if (!checked.success) return { ok: false, message: firstError(checked)! }
  const db = publicClient()
  if (!db) return { ok: false, message: NOT_READY }
  const { data: reference, error } = await db.rpc('enroll_training', {
    p_slug: str(f, 'slug'), p_name: name, p_email: email, p_phone: phone, p_company: str(f, 'company'), p_message: str(f, 'message'),
  })
  if (error?.message?.includes('rate_limit')) return { ok: false, message: LIMIT }
  if (error?.message?.includes('unknown_training')) return { ok: false, message: "Cette formation n'est plus ouverte aux inscriptions." }
  if (error || !reference) return { ok: false, message: "L'inscription n'a pas pu être enregistrée. Réessayez dans un instant." }
  const pay = await created('training', String(reference), `formation « ${str(f, 'slug').replace(/-/g, ' ')} »`, { name, email, phone }, [str(f, 'company'), str(f, 'message')].filter(Boolean))
  if (pay) return { ok: true, message: `Inscription ${reference} enregistrée. ${PAY_NOW}`, pay }
  return { ok: true, message: `Inscription ${reference} enregistrée. Nous vous contactons pour confirmer votre place et le règlement.` }
}

export async function registerEvent(_: FormState, f: FormData): Promise<FormState> {
  const blocked = spam(f)
  if (blocked) return blocked
  if (!(await allow('event', 10, HOUR))) return { ok: false, message: TOO_MANY }
  const name = str(f, 'name'), email = str(f, 'email'), phone = str(f, 'phone')
  if (!name || !email || !phone) return { ok: false, message: 'Merci de renseigner votre nom, votre e-mail et votre téléphone.' }
  const checked = eventForm.safeParse(formObject(f))
  if (!checked.success) return { ok: false, message: firstError(checked)! }
  const db = publicClient()
  if (!db) return { ok: false, message: NOT_READY }
  const { data: reference, error } = await db.rpc('register_event', {
    p_slug: str(f, 'slug'), p_name: name, p_email: email, p_phone: phone, p_company: str(f, 'company'),
    p_seats: Math.min(10, Math.max(1, Math.floor(Number(str(f, 'seats')) || 1))), p_message: str(f, 'message'),
  })
  const e = error?.message ?? ''
  if (e.includes('rate_limit')) return { ok: false, message: LIMIT }
  if (e.includes('full')) return { ok: false, message: "Il n'y a plus assez de places pour cet événement. Réduisez le nombre de places ou contactez-nous." }
  if (e.includes('closed')) return { ok: false, message: 'Les inscriptions à cet événement sont fermées.' }
  if (error || !reference) return { ok: false, message: "L'inscription n'a pas pu être enregistrée. Réessayez dans un instant." }
  const pay = await created('event', String(reference), `événement « ${str(f, 'slug').replace(/-/g, ' ')} », ${str(f, 'seats') || 1} place(s)`, { name, email, phone }, [str(f, 'company'), str(f, 'message')].filter(Boolean))
  if (pay) return { ok: true, message: `Inscription ${reference} enregistrée. ${PAY_NOW}`, pay }
  return { ok: true, message: `Inscription ${reference} enregistrée. Vous recevrez une confirmation de notre équipe.` }
}

/** Après le widget Kkiapay : vérifie la transaction auprès de Kkiapay puis marque la référence comme payée. */
export async function confirmPayment(kind: Pay['kind'], reference: string, transactionId: string): Promise<FormState> {
  const fail = (message: string): FormState => ({ ok: false, message })
  if (!(await allow('confirm', 20, 10 * MIN))) return fail(TOO_MANY)
  if (!['order', 'training', 'event'].includes(kind) || !/^[A-Z]{3}-[A-F0-9]{8}$/.test(reference) || !/^[\w-]{3,80}$/.test(transactionId)) return fail('Paiement non reconnu.')
  const keys = await activeKeys()
  const token = accessToken()
  const db = publicClient()
  if (!keys || !token || !db) return fail(`Paiement reçu par Kkiapay mais non vérifié automatiquement. Notre équipe le contrôle : gardez la référence ${reference} et le numéro ${transactionId}.`)
  const tx = await verifyTransaction(keys, transactionId)
  if (!tx || String(tx.status).toUpperCase() !== 'SUCCESS') return fail(`Kkiapay n'a pas confirmé ce paiement. Si votre compte a été débité, contactez-nous avec la référence ${reference}.`)
  const paidAmount = Math.round(Number(tx.amount) || 0)
  const { data: res, error } = await db.rpc('mark_paid', { p_token: token, p_kind: kind, p_reference: reference, p_tx: transactionId, p_amount: paidAmount })
  if (error?.message?.includes('duplicate')) return fail('Ce paiement a déjà été enregistré.')
  if (error?.message?.includes('amount_mismatch')) return fail(`Le montant payé ne correspond pas au montant dû. Contactez-nous avec la référence ${reference}.`)
  if (error?.message?.includes('not_pending')) return { ok: true, message: `La référence ${reference} est déjà réglée. Merci !` }
  if (error) return fail(`Paiement reçu, mais l'enregistrement a échoué. Notre équipe le contrôle : référence ${reference}, transaction ${transactionId}.`)
  const r = res as { status: string; paid: number; total: number; next: number | null }
  const { data: rec } = await db.rpc('payment_record', { p_token: token, p_kind: kind, p_reference: reference })
  const it = rec as { name: string; email: string; phone: string; label: string; plan: Installment[] | null } | null
  const rest = r.total - r.paid
  let nextDue = ''
  if (it?.plan && rest > 0) { let cum = 0; for (const e of it.plan) { cum += e.amount; if (cum > r.paid) { nextDue = new Date(e.due).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); break } } }
  const restLine = rest > 0 ? `Reste à payer : ${fcfa(rest)}${r.next ? `, prochaine échéance ${fcfa(r.next)}${nextDue ? ` au plus tard le ${nextDue}` : ''}` : ''}.` : 'Votre dossier est entièrement réglé.'
  if (it) notify({
    event: 'payment_received',
    client: { name: it.name, email: it.email, phone: it.phone, subject: `Paiement reçu : ${reference}`, title: 'Paiement reçu, merci !', lines: [`Nous avons bien reçu ${fcfa(paidAmount)} pour ${it.label} (référence ${reference}).`, restLine, `Transaction Kkiapay : ${transactionId}.`], cta: rest > 0 ? { label: 'Régler la suite', url: payLink(reference) } : undefined },
    admin: { to: 'direction', subject: `Paiement reçu ${fcfa(paidAmount)} · ${reference}`, lines: [`${it.name} · ${it.label}`, `Payé : ${fcfa(r.paid)} sur ${fcfa(r.total)}.`, `Transaction Kkiapay ${transactionId} (${keys.sandbox ? 'sandbox' : 'production'}).`] },
  })
  if (rest > 0) return { ok: true, message: `Versement de ${fcfa(paidAmount)} confirmé pour ${reference}. ${restLine} Vous recevrez un rappel avant chaque échéance.` }
  return { ok: true, message: `Paiement confirmé pour ${reference}. Merci ! Votre dossier est entièrement réglé.` }
}

/** Le client choisit de payer en une fois ou en plusieurs versements (avant le premier paiement). */
export async function choosePlan(pay: Pay, n: number): Promise<{ ok: boolean; message?: string; pay?: Pay }> {
  const db = publicClient()
  if (!db || !/^[A-Z]{3}-[A-F0-9]{8}$/.test(pay.reference) || !Number.isInteger(n) || n < 1 || n > 12) return { ok: false, message: 'Choix non valide.' }
  const { data, error } = await db.rpc('choose_plan', { p_kind: pay.kind, p_reference: pay.reference, p_n: n })
  if (error?.message?.includes('locked')) return { ok: false, message: 'Un versement a déjà été effectué : l’échéancier ne peut plus être modifié.' }
  if (error || !data) return { ok: false, message: "Ce paiement en plusieurs fois n'est pas disponible pour cette référence." }
  const o = data as Options
  return { ok: true, pay: { ...pay, amount: o.next ?? o.remaining, total: o.total, paid: o.paid, remaining: o.remaining, plan: o.plan, options: o.options ?? [] } }
}


/** Page publique « Payer en ligne » : retrouve une référence en attente grâce à l'e-mail utilisé. */
export async function lookupPayment(_: FormState, f: FormData): Promise<FormState> {
  // Protège contre l'énumération des références : peu d'essais par adresse IP.
  if (!(await allow('lookup', 12, 10 * MIN))) return { ok: false, message: TOO_MANY }
  const reference = str(f, 'reference').toUpperCase().replace(/\s+/g, ''), email = str(f, 'email')
  if (!/^(AIT|FOR|EVT)-[A-F0-9]{8}$/.test(reference)) return { ok: false, message: 'Référence non reconnue. Elle ressemble à AIT-1A2B3C4D (commande), FOR-… (formation) ou EVT-… (événement).' }
  if (!email) return { ok: false, message: "Indiquez l'adresse e-mail utilisée lors de la commande ou de l'inscription." }
  if (!lookupForm.safeParse({ reference, email }).success) return { ok: false, message: "L'adresse e-mail ne semble pas valide." }
  const db = publicClient()
  if (!db) return { ok: false, message: NOT_READY }
  const { data } = await db.rpc('payment_lookup', { p_reference: reference, p_email: email })
  const r = data as { kind: Pay['kind']; label: string; amount: number; status: string; name: string; phone: string } | null
  if (!r) return { ok: false, message: 'Aucune commande ni inscription ne correspond à cette référence et cette adresse e-mail.' }
  if (r.status === 'paid') return { ok: true, message: `${r.label} : déjà réglée. Merci !` }
  if (r.status === 'cancelled' || r.status === 'failed') return { ok: false, message: `${r.label} : cette référence a été annulée. Contactez-nous si besoin.` }
  if (!r.amount) return { ok: true, message: `${r.label} : rien à payer, c'est gratuit.` }
  const pay = await payFor(r.kind, reference, r.name, email, r.phone)
  if (!pay) return { ok: false, message: `${r.label} : ${new Intl.NumberFormat('fr-FR').format(r.amount)} FCFA à régler. Le paiement en ligne est momentanément indisponible : contactez-nous pour régler autrement.` }
  return { ok: true, message: pay.paid > 0 ? `${r.label} · déjà réglé ${fcfa(pay.paid)} sur ${fcfa(pay.total)}.` : `${r.label} · montant total ${fcfa(pay.total)}.`, pay }
}

