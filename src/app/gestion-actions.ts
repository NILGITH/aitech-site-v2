'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@supabase/supabase-js'
import { sessionClient } from '@/lib/supabase'
import { can, getAccess, type Access, type Perm } from '@/lib/access'
import { loadConfig, sendEmail, sendWhatsApp } from '@/lib/notify'
import { totals, type QItem } from '@/lib/quotes'
import { parseProofs } from '@/lib/compta-files'

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
const num = (f: FormData, k: string) => { const n = Number(str(f, k).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0 }
const date = (f: FormData, k: string) => /^\d{4}-\d{2}-\d{2}$/.test(str(f, k)) ? str(f, k) : null
/** Retour sur la page d'où vient le formulaire (chemin interne uniquement). */
const back = (f: FormData, fallback: string) => { const b = str(f, 'back'); return b.startsWith('/admin/') ? b : fallback }

async function need(...perms: Perm[]) {
  const a = await getAccess()
  if (!a) redirect('/admin/login')
  if (!perms.some((p) => can(a, p))) redirect(`/admin?refus=${perms[0]}`)
  const db = await sessionClient()
  if (!db) redirect('/admin/login')
  return { a, db }
}
const done = (f: FormData, fallback: string, msg?: string, err = false): never => {
  const to = back(f, fallback)
  revalidatePath('/admin/compta'); revalidatePath('/admin/recouvrement'); revalidatePath('/admin/rh')
  redirect(msg ? `${to}${to.includes('?') ? '&' : '?'}${err ? 'err' : 'ok'}=${encodeURIComponent(msg)}` : to)
}

/** Toute modification ou suppression demande le mot de passe de la session : on le revérifie auprès de Supabase sans toucher à la session en cours. */
async function pwd(a: Access, f: FormData, fallback: string) {
  const password = String(f.get('password') ?? '')
  if (!password) done(f, fallback, 'Saisissez votre mot de passe pour confirmer.', true)
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anon || !a.email) done(f, fallback, 'Vérification impossible pour le moment.', true)
  const c = createClient(url!, anon!, { auth: { persistSession: false, autoRefreshToken: false } })
  const { error } = await c.auth.signInWithPassword({ email: a.email, password })
  if (error) done(f, fallback, 'Mot de passe incorrect : rien n’a été modifié.', true)
}

/* ───────── Comptabilité ───────── */
async function createInvoice(db: NonNullable<Awaited<ReturnType<typeof sessionClient>>>, row: Record<string, unknown>) {
  for (let i = 0; i < 3; i++) {
    const { data: number } = await db.rpc('acc_next_invoice_number')
    const { data, error } = await db.from('acc_invoices').insert({ ...row, number }).select('id').single()
    if (error?.code === '23505') continue
    return error ? null : (data?.id as string)
  }
  return null
}

export async function saveInvoice(f: FormData) {
  const { a, db } = await need('compta.compta.ecrire')
  const client = str(f, 'client_name'), amount = num(f, 'amount')
  if (!client || amount <= 0) done(f, '/admin/compta', 'Indiquez le client et un montant supérieur à 0.')
  const id = await createInvoice(db, { client_name: client, client_email: str(f, 'client_email') || null, client_phone: str(f, 'client_phone') || null, subject: str(f, 'subject') || null, issued_on: date(f, 'issued_on') ?? new Date().toISOString().slice(0, 10), due_on: date(f, 'due_on'), amount, created_by: a.user_id })
  done(f, '/admin/compta', id ? 'Facture créée.' : 'La facture n’a pas pu être créée.')
}

/** Proforma (ou devis) accepté → facture du même montant TTC. */
export async function invoiceFromQuote(f: FormData) {
  const { a, db } = await need('compta.compta.ecrire')
  const qid = str(f, 'quote_id')
  const { data: ex } = await db.from('acc_invoices').select('id').eq('quote_id', qid).neq('status', 'annulee').limit(1).maybeSingle()
  if (ex) done(f, '/admin/compta', 'Une facture existe déjà pour ce document.')
  const { data: q } = await db.from('quotes').select('*, items:quote_items(qty, unit_price, offered, discount_type, discount_value)').eq('id', qid).maybeSingle()
  if (!q) done(f, '/admin/compta', 'Document introuvable.')
  const ttc = totals((q!.items as QItem[]).map((i) => ({ ...i, designation: '', spec: null, period: null })), Number(q!.tva_rate) || 0).ttc
  const due = new Date(); due.setDate(due.getDate() + 30)
  const id = await createInvoice(db, { quote_id: qid, client_name: q!.client_name, client_email: q!.email, client_phone: q!.phone, subject: q!.subject, due_on: due.toISOString().slice(0, 10), amount: ttc, created_by: a.user_id })
  if (!id) done(f, '/admin/compta', 'La facture n’a pas pu être créée.', true)
  const { data: made } = await db.from('acc_invoices').select('number').eq('id', id!).maybeSingle()
  redirect(`/admin/compta?q=${encodeURIComponent(made?.number ?? '')}&ok=${encodeURIComponent('Facture créée depuis le document (échéance à 30 jours, modifiable).')}`)
}

export async function updateInvoiceDue(f: FormData) {
  const { a, db } = await need('compta.compta.ecrire', 'recouvrement.impayes.relancer')
  await pwd(a, f, '/admin/compta')
  await db.from('acc_invoices').update({ due_on: date(f, 'due_on') }).eq('id', str(f, 'id'))
  done(f, '/admin/compta', 'Échéance mise à jour.')
}

export async function cancelInvoice(f: FormData) {
  const { a, db } = await need('compta.compta.supprimer')
  await pwd(a, f, '/admin/compta')
  const id = str(f, 'id')
  const { count } = await db.from('acc_payments').select('id', { count: 'exact', head: true }).eq('invoice_id', id)
  if (count) done(f, '/admin/compta', 'Cette facture a des encaissements : supprimez-les d’abord.')
  await db.from('acc_invoices').update({ status: 'annulee' }).eq('id', id)
  done(f, '/admin/compta', 'Facture annulée.')
}

export async function toggleLitigation(f: FormData) {
  const { db } = await need('compta.compta.ecrire', 'recouvrement.impayes.relancer')
  await db.from('acc_invoices').update({ litigation: str(f, 'value') === '1' }).eq('id', str(f, 'id'))
  done(f, '/admin/recouvrement')
}

export async function addPayment(f: FormData) {
  const { a, db } = await need('compta.compta.ecrire', 'recouvrement.impayes.relancer')
  const id = str(f, 'invoice_id'), amount = num(f, 'amount')
  const { data: inv } = await db.from('acc_invoice_balances').select('remaining').eq('id', id).maybeSingle()
  if (!inv || amount <= 0) done(f, '/admin/compta', 'Montant invalide.')
  if (amount > Number(inv!.remaining)) done(f, '/admin/compta', `Le montant dépasse le reste à payer (${new Intl.NumberFormat('fr-FR').format(Number(inv!.remaining))} FCFA).`)
  const mode = ['especes', 'virement', 'cheque', 'mobile_money', 'carte', 'autre'].includes(str(f, 'mode')) ? str(f, 'mode') : 'virement'
  // Chaque encaissement entre dans un compte de trésorerie (caisse, banque ou mobile money).
  const accountId = str(f, 'account_id')
  if (!accountId) done(f, '/admin/compta', 'Choisissez le compte sur lequel l’argent est encaissé (créez-en un dans l’onglet Comptes si besoin).', true)
  const { error } = await db.from('acc_payments').insert({ invoice_id: id, amount, paid_on: date(f, 'paid_on') ?? new Date().toISOString().slice(0, 10), mode, account_id: accountId, reference: str(f, 'reference') || null, notes: str(f, 'notes') || null, files: parseProofs(str(f, 'files')), created_by: a.user_id })
  if (error) done(f, '/admin/compta', 'Encaissement non enregistré : vérifiez le compte choisi.', true)
  const left = Number(inv!.remaining) - amount
  done(f, '/admin/compta', left > 0 ? `Encaissement enregistré. Reste à payer sur la facture : ${new Intl.NumberFormat('fr-FR').format(left)} FCFA (vous pouvez encaisser à nouveau).` : 'Encaissement enregistré : la facture est soldée.')
}

export async function deletePayment(f: FormData) {
  const { a, db } = await need('compta.compta.supprimer')
  await pwd(a, f, '/admin/compta')
  await db.from('acc_payments').delete().eq('id', str(f, 'id'))
  done(f, '/admin/compta', 'Encaissement supprimé.')
}

export async function saveAccount(f: FormData) {
  const { db } = await need('compta.compta.ecrire')
  const name = str(f, 'name')
  if (!name) done(f, '/admin/compta?tab=comptes', 'Indiquez le nom du compte.')
  const kind = ['caisse', 'banque', 'mobile_money'].includes(str(f, 'kind')) ? str(f, 'kind') : 'banque'
  await db.from('acc_accounts').insert({ name, kind, number: str(f, 'number') || null, opening: num(f, 'opening') })
  done(f, '/admin/compta?tab=comptes', 'Compte ajouté.')
}

export async function saveExpense(f: FormData) {
  const { a, db } = await need('compta.compta.ecrire')
  const amount = num(f, 'amount')
  if (amount <= 0) done(f, '/admin/compta?tab=depenses', 'Indiquez un montant supérieur à 0.')
  const status = str(f, 'status') === 'a_payer' ? 'a_payer' : 'paye'
  // Une dépense payée est retirée d'un compte de trésorerie.
  if (status === 'paye' && !str(f, 'account_id')) done(f, '/admin/compta?tab=depenses', 'Choisissez le compte qui paie cette dépense, ou mettez-la « À payer ».', true)
  const { error } = await db.from('acc_expenses').insert({ spent_on: date(f, 'spent_on') ?? new Date().toISOString().slice(0, 10), category: str(f, 'category') || 'autre', beneficiary: str(f, 'beneficiary') || null, description: str(f, 'description') || null, amount, account_id: str(f, 'account_id') || null, status, files: parseProofs(str(f, 'files')), created_by: a.user_id })
  if (error) done(f, '/admin/compta?tab=depenses', 'Dépense non enregistrée.', true)
  done(f, '/admin/compta?tab=depenses', status === 'paye' ? 'Dépense enregistrée et retirée du compte.' : 'Dépense enregistrée : elle sera retirée du compte quand vous la paierez.')
}

export async function payExpense(f: FormData) {
  const { db } = await need('compta.compta.ecrire')
  if (!str(f, 'account_id')) done(f, '/admin/compta?tab=depenses', 'Choisissez le compte qui paie cette dépense.', true)
  const proofs = parseProofs(str(f, 'files'))
  const { data: cur } = await db.from('acc_expenses').select('files').eq('id', str(f, 'id')).maybeSingle()
  const { error } = await db.from('acc_expenses').update({ status: 'paye', account_id: str(f, 'account_id'), ...(proofs.length ? { files: [...parseProofs(cur?.files), ...proofs].slice(0, 8) } : {}) }).eq('id', str(f, 'id'))
  done(f, '/admin/compta?tab=depenses', error ? 'Paiement non enregistré.' : 'Dépense payée et retirée du compte.', !!error)
}

export async function deleteExpense(f: FormData) {
  const { a, db } = await need('compta.compta.supprimer')
  await pwd(a, f, '/admin/compta?tab=depenses')
  await db.from('acc_expenses').delete().eq('id', str(f, 'id'))
  done(f, '/admin/compta?tab=depenses', 'Dépense supprimée.')
}

/* ───────── Recouvrement ───────── */
/** Journalise une relance ; pour e-mail / WhatsApp, le message part aussi vraiment si la case « envoyer » est cochée. */
export async function addDunning(f: FormData) {
  const { a, db } = await need('compta.compta.ecrire', 'recouvrement.impayes.relancer')
  const id = str(f, 'invoice_id')
  const kind = ['email', 'whatsapp', 'appel', 'visite', 'mise_en_demeure'].includes(str(f, 'kind')) ? str(f, 'kind') : 'appel'
  const { data: inv } = await db.from('acc_invoice_balances').select('*').eq('id', id).maybeSingle()
  if (!inv) done(f, '/admin/recouvrement', 'Facture introuvable.')
  let sent = false
  if (str(f, 'send') === '1' && (kind === 'email' || kind === 'mise_en_demeure' || kind === 'whatsapp')) {
    const c = await loadConfig()
    const rest = new Intl.NumberFormat('fr-FR').format(Number(inv!.remaining))
    const first = String(inv!.client_name).split(' ')[0]
    const note = str(f, 'note')
    const text = `Facture ${inv!.number} : il reste ${rest} FCFA à régler${inv!.due_on ? ` (échéance du ${new Date(inv!.due_on).toLocaleDateString('fr-FR')})` : ''}.`
    if (c) {
      if (kind !== 'whatsapp' && inv!.client_email) sent = await sendEmail(c, inv!.client_email, `AITECH · Rappel de paiement ${inv!.number}`, kind === 'mise_en_demeure' ? 'Mise en demeure de payer' : 'Rappel de paiement', [`Bonjour ${first},`, text, ...(note ? [note] : []), 'Merci de régulariser dès que possible ou de nous contacter si le règlement est déjà en cours.'], 'dunning')
      if (!sent && inv!.client_phone) sent = await sendWhatsApp(c, inv!.client_phone, first, `${text}${note ? ' ' + note : ''} Merci de régulariser.`, 'dunning')
    }
    if (!sent) { await db.from('acc_dunning').insert({ invoice_id: id, kind, note: note || null, promised_on: date(f, 'promised_on'), sent: false, done_by: a.user_id }); done(f, '/admin/recouvrement', 'Le message n’a pas pu partir (canal désactivé ou coordonnées manquantes). La relance est notée dans le journal.') }
  }
  await db.from('acc_dunning').insert({ invoice_id: id, kind, note: str(f, 'note') || null, promised_on: date(f, 'promised_on'), sent, done_by: a.user_id })
  done(f, '/admin/recouvrement', sent ? 'Relance envoyée et notée.' : 'Relance notée dans le journal.')
}

/* ───────── Ressources humaines ───────── */
export async function saveEmployee(f: FormData) {
  const { a, db } = await need('rh.employes.modifier')
  const id = str(f, 'id'), name = str(f, 'full_name')
  if (id) await pwd(a, f, `/admin/rh?edit=${id}`)
  if (!name) done(f, '/admin/rh', 'Indiquez le nom.')
  const row = { full_name: name, job: str(f, 'job') || null, email: str(f, 'email') || null, phone: str(f, 'phone') || null, hired_on: date(f, 'hired_on'), salary: num(f, 'salary'), status: ['actif', 'absent', 'sorti'].includes(str(f, 'status')) ? str(f, 'status') : 'actif',
    department: str(f, 'department').slice(0, 80) || null, contract_type: ['cdi', 'cdd', 'stage', 'prestataire', 'autre'].includes(str(f, 'contract_type')) ? str(f, 'contract_type') : null, contract_end: date(f, 'contract_end'),
    birth_date: date(f, 'birth_date'), address: str(f, 'address').slice(0, 250) || null, emergency_name: str(f, 'emergency_name').slice(0, 120) || null, emergency_phone: str(f, 'emergency_phone').slice(0, 40) || null, cnps_number: str(f, 'cnps_number').slice(0, 40) || null, notes: str(f, 'notes').slice(0, 2000) || null }
  if (id) await db.from('hr_employees').update(row).eq('id', id); else await db.from('hr_employees').insert(row)
  done(f, '/admin/rh', id ? 'Employé mis à jour.' : 'Employé ajouté.')
}

/** Génère les bulletins du mois pour tous les employés actifs (une seule fois par employé et par mois). */
export async function generatePayslips(f: FormData) {
  const { db } = await need('rh.paie.generer')
  const year = Number(str(f, 'year')), month = Number(str(f, 'month'))
  if (!year || month < 1 || month > 12) done(f, '/admin/rh?tab=paie')
  const { data: emps } = await db.from('hr_employees').select('id, salary').eq('status', 'actif')
  const rows = (emps ?? []).map((e) => ({ employee_id: e.id, year, month, base: e.salary }))
  if (rows.length) await db.from('hr_payslips').upsert(rows, { onConflict: 'employee_id,year,month', ignoreDuplicates: true })
  done(f, `/admin/rh?tab=paie&y=${year}&m=${month}`, 'Bulletins générés.')
}

export async function savePayslip(f: FormData) {
  const { a, db } = await need('rh.paie.generer')
  await pwd(a, f, '/admin/rh?tab=paie')
  const id = str(f, 'id')
  await db.from('hr_payslips').update({ bonus: num(f, 'bonus'), deductions: num(f, 'deductions') }).eq('id', id).eq('status', 'brouillon')
  done(f, back(f, '/admin/rh?tab=paie'), 'Bulletin enregistré.')
}

/** Marque le bulletin payé et crée la dépense « salaire » correspondante (une seule fois). */
export async function payPayslip(f: FormData) {
  const { a, db } = await need('rh.paie.payer')
  const id = str(f, 'id')
  const { data: p } = await db.from('hr_payslips').select('*, emp:hr_employees(full_name)').eq('id', id).maybeSingle()
  if (!p || p.status === 'paye') done(f, '/admin/rh?tab=paie')
  const net = Number(p!.base) + Number(p!.bonus) - Number(p!.deductions)
  await db.from('hr_payslips').update({ status: 'paye', paid_on: new Date().toISOString().slice(0, 10) }).eq('id', id)
  if (can(a, 'compta.compta.ecrire') && net > 0) await db.from('acc_expenses').insert({ category: 'salaire', beneficiary: (p!.emp as { full_name: string } | null)?.full_name ?? null, description: `Salaire ${String(p!.month).padStart(2, '0')}/${p!.year}`, amount: net, account_id: str(f, 'account_id') || null, status: 'paye', created_by: a.user_id })
  done(f, back(f, '/admin/rh?tab=paie'), 'Salaire payé.')
}

export async function saveLeave(f: FormData) {
  const { db } = await need('rh.conges.saisir')
  const s = date(f, 'starts_on'), e = date(f, 'ends_on')
  if (!str(f, 'employee_id') || !s || !e || e < s) done(f, '/admin/rh?tab=conges', 'Vérifiez l’employé et les dates.')
  await db.from('hr_leaves').insert({ employee_id: str(f, 'employee_id'), kind: ['conge', 'maladie', 'permission', 'autre'].includes(str(f, 'kind')) ? str(f, 'kind') : 'conge', starts_on: s, ends_on: e, note: str(f, 'note') || null })
  done(f, '/admin/rh?tab=conges', 'Demande enregistrée.')
}

export async function decideLeave(f: FormData) {
  const { db } = await need('rh.conges.decider')
  const st = str(f, 'status')
  if (!['accepte', 'refuse', 'en_attente'].includes(st)) return
  await db.from('hr_leaves').update({ status: st }).eq('id', str(f, 'id'))
  done(f, '/admin/rh?tab=conges')
}

/* ───────── Modifications et suppressions (mot de passe exigé) ───────── */
export async function updateInvoice(f: FormData) {
  const { a, db } = await need('compta.compta.ecrire')
  await pwd(a, f, '/admin/compta')
  const id = str(f, 'id'), client = str(f, 'client_name'), amount = num(f, 'amount')
  if (!client || amount <= 0) done(f, '/admin/compta', 'Indiquez le client et un montant supérieur à 0.', true)
  const { data: b } = await db.from('acc_invoice_balances').select('paid').eq('id', id).maybeSingle()
  if (b && amount < Number(b.paid)) done(f, '/admin/compta', 'Le montant ne peut pas être inférieur aux encaissements déjà enregistrés.', true)
  await db.from('acc_invoices').update({ client_name: client, client_email: str(f, 'client_email') || null, client_phone: str(f, 'client_phone') || null, subject: str(f, 'subject') || null, amount, issued_on: date(f, 'issued_on') ?? undefined, due_on: date(f, 'due_on') }).eq('id', id)
  done(f, '/admin/compta', 'Facture modifiée.')
}

export async function deleteInvoice(f: FormData) {
  const { a, db } = await need('compta.compta.supprimer')
  await pwd(a, f, '/admin/compta')
  await db.from('acc_invoices').delete().eq('id', str(f, 'id'))
  done(f, '/admin/compta', 'Facture supprimée avec ses encaissements et relances.')
}

export async function updateExpense(f: FormData) {
  const { a, db } = await need('compta.compta.ecrire')
  await pwd(a, f, '/admin/compta?tab=depenses')
  const amount = num(f, 'amount')
  if (amount <= 0) done(f, '/admin/compta?tab=depenses', 'Indiquez un montant supérieur à 0.', true)
  const { data: cur } = await db.from('acc_expenses').select('status').eq('id', str(f, 'id')).maybeSingle()
  if (cur?.status === 'paye' && !str(f, 'account_id')) done(f, '/admin/compta?tab=depenses', 'Une dépense payée doit être rattachée à un compte.', true)
  await db.from('acc_expenses').update({ spent_on: date(f, 'spent_on') ?? undefined, category: str(f, 'category') || 'autre', beneficiary: str(f, 'beneficiary') || null, description: str(f, 'description') || null, amount, account_id: str(f, 'account_id') || null, files: parseProofs(str(f, 'files')) }).eq('id', str(f, 'id'))
  done(f, '/admin/compta?tab=depenses', 'Dépense modifiée.')
}

export async function updateAccount(f: FormData) {
  const { a, db } = await need('compta.compta.ecrire')
  await pwd(a, f, '/admin/compta?tab=comptes')
  const name = str(f, 'name')
  if (!name) done(f, '/admin/compta?tab=comptes', 'Indiquez le nom du compte.', true)
  const kind = ['caisse', 'banque', 'mobile_money'].includes(str(f, 'kind')) ? str(f, 'kind') : 'banque'
  await db.from('acc_accounts').update({ name, kind, number: str(f, 'number') || null, opening: num(f, 'opening') }).eq('id', str(f, 'id'))
  done(f, '/admin/compta?tab=comptes', 'Compte modifié.')
}

export async function deleteAccount(f: FormData) {
  const { a, db } = await need('compta.compta.supprimer')
  await pwd(a, f, '/admin/compta?tab=comptes')
  const { error } = await db.from('acc_accounts').delete().eq('id', str(f, 'id'))
  if (error) done(f, '/admin/compta?tab=comptes', 'Ce compte a des encaissements ou des dépenses : il ne peut pas être supprimé. Transférez-les d’abord vers un autre compte.', true)
  done(f, '/admin/compta?tab=comptes', 'Compte supprimé.')
}

export async function deleteDunning(f: FormData) {
  const { a, db } = await need('compta.compta.supprimer', 'recouvrement.impayes.supprimer')
  await pwd(a, f, '/admin/recouvrement')
  await db.from('acc_dunning').delete().eq('id', str(f, 'id'))
  done(f, '/admin/recouvrement', 'Relance supprimée du journal.')
}

export async function deleteEmployee(f: FormData) {
  const { a, db } = await need('rh.employes.supprimer')
  await pwd(a, f, '/admin/rh')
  await db.from('hr_employees').delete().eq('id', str(f, 'id'))
  done(f, '/admin/rh', 'Employé supprimé avec ses bulletins et congés.')
}

export async function deletePayslip(f: FormData) {
  const { a, db } = await need('rh.paie.supprimer')
  await pwd(a, f, '/admin/rh?tab=paie')
  await db.from('hr_payslips').delete().eq('id', str(f, 'id')).eq('status', 'brouillon')
  done(f, back(f, '/admin/rh?tab=paie'), 'Bulletin supprimé.')
}

export async function deleteLeave(f: FormData) {
  const { a, db } = await need('rh.conges.supprimer')
  await pwd(a, f, '/admin/rh?tab=conges')
  await db.from('hr_leaves').delete().eq('id', str(f, 'id'))
  done(f, '/admin/rh?tab=conges', 'Demande supprimée.')
}
