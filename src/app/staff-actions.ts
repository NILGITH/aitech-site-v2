'use server'
import { str, requireAdmin } from '@/lib/action-helpers'
import type { FormState } from '@/app/actions'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { publicClient, sessionClient } from '@/lib/supabase'
import { getAccess, onlyTeamSpace, type Access } from '@/lib/access'
import { covers } from '@/lib/perms'
import { loadConfig, sendEmail } from '@/lib/notify'
import { SITE_URL, ADMIN_URL } from '@/lib/site'
import { createHash, randomBytes } from 'node:crypto'
import { allow, TOO_MANY } from '@/lib/ratelimit'
const MIN = 60_000
const NOT_READY = "La base de données n'est pas encore connectée : votre demande n'a pas pu être enregistrée."

// ---------- Utilisateurs, profils et autorisations

/** Invite une personne : un lien personnel (valable 7 jours) lui permet de choisir son mot de passe. */
export async function inviteUser(_: FormState & { link?: string }, f: FormData): Promise<FormState & { link?: string }> {
  const db = await requireAdmin('utilisateurs.personnes')
  const email = str(f, 'email').toLowerCase(), full_name = str(f, 'full_name'), role_id = str(f, 'role_id')
  if (!/^\S+@\S+\.\S+$/.test(email) || !role_id) return { ok: false, message: 'Indiquez une adresse e-mail valide et un profil.' }
  const token = randomBytes(24).toString('base64url')
  const { data: me } = await db.auth.getUser()
  const { error } = await db.from('staff_invites').insert({ email, full_name: full_name || null, role_id, token_hash: createHash('sha256').update(token).digest('hex'), invited_by: me.user?.id })
  if (error) return { ok: false, message: "L'invitation n'a pas pu être créée." }
  const link = `${ADMIN_URL}/admin/invitation?jeton=${token}`
  const c = await loadConfig()
  const sent = c ? await sendEmail(c, email, 'Votre accès au backoffice AITECH', 'Votre espace personnel AITECH est prêt',
    [`Bonjour${full_name ? ` ${full_name}` : ''},`, 'Un accès personnel AITECH (tâches du jour, rapport du soir, backoffice selon votre profil) a été créé pour vous. Cliquez sur le bouton ci-dessous pour choisir votre mot de passe. Le lien est valable 7 jours.'], 'invite', { label: 'Activer mon accès', url: link }) : false
  revalidatePath('/admin/parametres/utilisateurs')
  return sent
    ? { ok: true, message: `Invitation envoyée par e-mail à ${email}.`, link }
    : { ok: true, message: `Invitation créée, mais l'e-mail n'a pas pu partir (notifications e-mail désactivées ?). Transmettez ce lien à ${email} :`, link }
}

export async function cancelInvite(f: FormData) {
  const db = await requireAdmin('utilisateurs.personnes')
  await db.from('staff_invites').delete().eq('id', str(f, 'id')).is('accepted_at', null)
  revalidatePath('/admin/parametres/utilisateurs')
}

/** Modifie le profil ou l'état (actif / suspendu) d'un membre de l'équipe. */
export async function updateStaff(_: FormState, f: FormData): Promise<FormState> {
  const db = await requireAdmin('utilisateurs.personnes')
  const { error } = await db.from('admins').update({ role_id: str(f, 'role_id'), active: f.get('active') === 'on', full_name: str(f, 'full_name') || null }).eq('user_id', str(f, 'user_id'))
  if (error?.message?.includes('self_change')) return { ok: false, message: 'Vous ne pouvez pas modifier votre propre profil ni vous suspendre.' }
  if (error?.message?.includes('last_super')) return { ok: false, message: 'Il doit rester au moins un super administrateur actif.' }
  if (error) return { ok: false, message: "La modification n'a pas pu être enregistrée." }
  revalidatePath('/admin/parametres/utilisateurs')
  return { ok: true, message: 'Modifications enregistrées.' }
}

/** Retire l'accès au backoffice (le compte de connexion reste, sans aucun droit). */
export async function removeStaff(f: FormData) {
  const db = await requireAdmin('utilisateurs.personnes')
  await db.from('admins').delete().eq('user_id', str(f, 'user_id'))
  revalidatePath('/admin/parametres/utilisateurs')
}

/** Crée ou modifie un profil (rôle) et ses autorisations. */
export async function saveRole(_: FormState, f: FormData): Promise<FormState> {
  const db = await requireAdmin('utilisateurs.profils')
  const id = str(f, 'id'), name = str(f, 'name')
  if (!name) return { ok: false, message: 'Donnez un nom au profil.' }
  const permissions = f.getAll('perm').map(String).filter((p) => /^[a-z_]+(\.[a-z_]+){0,2}$/.test(p))
  const me = await getAccess()
  if (!me || permissions.some((p) => !me.permissions.some((h) => covers(h, p)))) return { ok: false, message: 'Vous ne pouvez accorder que des droits que vous détenez vous-même.' }
  const row = { name, description: str(f, 'description') || null, permissions }
  const { data: cur } = id ? await db.from('roles').select('is_system').eq('id', id).single() : { data: null }
  if (cur?.is_system) return { ok: false, message: 'Le profil Super administrateur ne peut pas être modifié.' }
  const { error } = id ? await db.from('roles').update(row).eq('id', id) : await db.from('roles').insert(row)
  if (error?.code === '23505') return { ok: false, message: 'Un profil porte déjà ce nom.' }
  if (error) return { ok: false, message: "Le profil n'a pas pu être enregistré." }
  revalidatePath('/admin/parametres/profils')
  return { ok: true, message: id ? 'Profil mis à jour.' : 'Profil créé.' }
}

export async function deleteRole(_: FormState, f: FormData): Promise<FormState> {
  const db = await requireAdmin('utilisateurs.profils')
  const id = str(f, 'id')
  const { count } = await db.from('admins').select('user_id', { count: 'exact', head: true }).eq('role_id', id)
  if (count) return { ok: false, message: `Ce profil est attribué à ${count} personne${count > 1 ? 's' : ''} : changez d'abord leur profil.` }
  const { error } = await db.from('roles').delete().eq('id', id).eq('is_system', false)
  if (error) return { ok: false, message: "Le profil n'a pas pu être supprimé." }
  revalidatePath('/admin/parametres/profils')
  return { ok: true, message: 'Profil supprimé.' }
}

/** Page d'invitation : la personne choisit son mot de passe ; le compte est créé et relié au profil prévu. */
export async function acceptInvite(_: FormState, f: FormData): Promise<FormState> {
  const token = str(f, 'jeton'), password = String(f.get('password') ?? ''), confirm = String(f.get('confirm') ?? '')
  if (password.length < 10) return { ok: false, message: 'Choisissez un mot de passe d’au moins 10 caractères.' }
  if (password !== confirm) return { ok: false, message: 'Les deux mots de passe ne sont pas identiques.' }
  const anon = publicClient(), db = await sessionClient()
  if (!anon || !db) return { ok: false, message: NOT_READY }
  const { data, error } = await anon.rpc('claim_invite', { p_token: token })
  if (error?.message?.includes('already_user')) return { ok: false, message: 'Un compte existe déjà avec cette adresse : connectez-vous directement, ou demandez à un administrateur de vous redonner l’accès.' }
  if (error || !data) return { ok: false, message: 'Ce lien d’invitation n’est plus valable. Demandez une nouvelle invitation.' }
  const { email } = data as { email: string }
  const { error: e2 } = await db.auth.signUp({ email, password })
  if (e2) return { ok: false, message: e2.message.includes('weak') || e2.message.includes('Password') ? 'Mot de passe trop faible : mélangez lettres, chiffres et symboles.' : 'Le compte n’a pas pu être créé. Réessayez.' }
  const { error: e3 } = await db.auth.signInWithPassword({ email, password })
  if (e3) return { ok: true, message: 'Compte créé. Connectez-vous avec votre e-mail et votre nouveau mot de passe.' }
  redirect('/admin')
}

/** Mon profil : nom affiché et changement de mot de passe. */
export async function updateMyProfile(_: FormState, f: FormData): Promise<FormState> {
  const db = await requireAdmin()
  const { data: me } = await db.auth.getUser()
  const full_name = str(f, 'full_name')
  await db.from('admins').update({ full_name: full_name || null }).eq('user_id', me.user!.id)
  const password = String(f.get('password') ?? ''), confirm = String(f.get('confirm') ?? '')
  if (password) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    const current = String(f.get('current') ?? '')
    if (f.get('reinit') === '1') { /* arrivée par le lien de réinitialisation : l'ancien mot de passe est oublié */ }
    else if (!current) return { ok: false, message: 'Saisissez votre mot de passe actuel pour en choisir un nouveau.' }
    if (f.get('reinit') !== '1') {
      if (!url || !anon || !me.user?.email) return { ok: false, message: 'Vérification impossible pour le moment.' }
      const { createClient } = await import('@supabase/supabase-js')
      const chk = await createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } }).auth.signInWithPassword({ email: me.user.email, password: current })
      if (chk.error) return { ok: false, message: 'Mot de passe actuel incorrect : rien n’a été modifié.' }
    }
    if (password.length < 10) return { ok: false, message: 'Le nouveau mot de passe doit faire au moins 10 caractères.' }
    if (password !== confirm) return { ok: false, message: 'Les deux mots de passe ne sont pas identiques.' }
    const { error } = await db.auth.updateUser({ password })
    if (error) return { ok: false, message: 'Le mot de passe n’a pas pu être changé : choisissez-en un plus robuste.' }
  }
  revalidatePath('/admin', 'layout')
  return { ok: true, message: password ? 'Profil et mot de passe mis à jour.' : 'Profil mis à jour.' }
}

/** Mot de passe oublié : envoie un lien de réinitialisation (e-mail Supabase). */
export async function requestPasswordReset(_: FormState, f: FormData): Promise<FormState> {
  if (!(await allow('reset', 5, 15 * MIN))) return { ok: false, message: TOO_MANY }
  const db = await sessionClient()
  const email = str(f, 'email')
  if (!db || !email) return { ok: false, message: 'Indiquez votre adresse e-mail.' }
  await db.auth.resetPasswordForEmail(email, { redirectTo: `${ADMIN_URL}/admin/auth/confirm?next=${encodeURIComponent('/admin/profil?reinit=1')}` })
  return { ok: true, message: 'Si cette adresse correspond à un compte, un lien de réinitialisation vient de lui être envoyé.' }
}

export async function signIn(_: FormState, f: FormData): Promise<FormState> {
  if (!(await allow('signin', 10, 15 * MIN))) return { ok: false, message: TOO_MANY }
  const db = await sessionClient()
  if (!db) return { ok: false, message: "La base de données n'est pas encore connectée." }
  const { error } = await db.auth.signInWithPassword({ email: str(f, 'email'), password: String(f.get('password') ?? '') })
  if (error) return { ok: false, message: 'E-mail ou mot de passe incorrect.' }
  const { data: ok } = await db.rpc('is_admin')
  if (!ok) { await db.auth.signOut(); return { ok: false, message: "Ce compte n'a pas (ou plus) accès au backoffice. Contactez un administrateur." } }
  const { data: acc } = await db.rpc('my_access')
  redirect(acc && onlyTeamSpace(acc as Access) ? '/equipe' : '/admin')
}

export async function signOut() {
  const db = await sessionClient()
  await db?.auth.signOut()
  redirect('/admin/login')
}

