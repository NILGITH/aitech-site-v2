'use server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { sessionClient } from '@/lib/supabase'
import { FREQ, KINDS, PRIORITIES, getKinds } from '@/lib/infra'
import { requireInfra } from '@/lib/infra-admin'

const clean = (v: FormDataEntryValue | null, max = 300) => String(v ?? '').trim().slice(0, max)
const UUID = /^[0-9a-f-]{36}$/i
const done = (to: string, msg: string, err = false): never => {
  revalidatePath('/admin/infogerance', 'layout')
  redirect(`${to}${to.includes('?') ? '&' : '?'}${err ? 'err' : 'ok'}=${encodeURIComponent(msg)}`)
}
async function ctx(back: string) {
  const { admin } = await requireInfra()
  if (!admin) return done(back, 'Réservé au responsable infogérance.', true)
  return (await sessionClient())!
}

const OPT = '/admin/infogerance/options'
export async function saveOption(f: FormData) {
  const db = await ctx(OPT)
  const id = clean(f.get('id'), 40), kind = clean(f.get('kind'), 30), label = clean(f.get('label'), 120)
  await getKinds()
  if (!KINDS[kind] || label.length < 2) return done(OPT, 'Choisissez un type et un libellé (2 caractères au moins).', true)
  const row = { kind, label, description: clean(f.get('description'), 300) || null, hint: clean(f.get('hint'), 300) || null, position: Number(clean(f.get('position'), 6)) || 0, active: f.get('active') === 'on' }
  if (id && UUID.test(id)) {
    const { error } = await db.from('infra_options').update(row).eq('id', id)
    return done(OPT, error ? 'Enregistrement impossible.' : 'Option mise à jour.', !!error)
  }
  const { data, error } = await db.from('infra_options').insert(row).select('id').single()
  if (error || !data) return done(OPT, 'Enregistrement impossible.', true)
  const lines = clean(f.get('subs'), 4000).split('\n').map((x) => x.trim().slice(0, 120)).filter((x) => x.length >= 2).slice(0, 30)
  if (lines.length) await db.from('infra_suboptions').insert(lines.map((label, i) => ({ option_id: data.id, label, priority: 'normale', position: i + 1, active: true })))
  return done(OPT, lines.length ? `Option ajoutée avec ${lines.length} sous-option${lines.length > 1 ? 's' : ''}.` : 'Option ajoutée. Ajoutez maintenant ses sous-options.')
}
export async function deleteOption(f: FormData) {
  const db = await ctx(OPT)
  const id = clean(f.get('id'), 40)
  if (!UUID.test(id)) return done(OPT, 'Option introuvable.', true)
  const { error } = await db.from('infra_options').delete().eq('id', id)
  return done(OPT, error ? 'Suppression impossible.' : 'Option supprimée avec ses sous-options. Les tickets existants conservent leur libellé.', !!error)
}
export async function saveSub(f: FormData) {
  const db = await ctx(OPT)
  const id = clean(f.get('id'), 40), option_id = clean(f.get('option_id'), 40), label = clean(f.get('label'), 120), priority = clean(f.get('priority'), 12) || 'normale'
  if (!UUID.test(option_id) || label.length < 2 || !PRIORITIES[priority]) return done(OPT, 'Renseignez l’option parente, un libellé et une urgence.', true)
  const row = { option_id, label, priority, description: clean(f.get('description'), 300) || null, hint: clean(f.get('hint'), 300) || null, position: Number(clean(f.get('position'), 6)) || 0, active: f.get('active') === 'on' }
  const { error } = id && UUID.test(id) ? await db.from('infra_suboptions').update(row).eq('id', id) : await db.from('infra_suboptions').insert(row)
  if (error) return done(OPT, 'Enregistrement impossible.', true)
  return done(OPT, id ? 'Sous-option mise à jour.' : 'Sous-option ajoutée.')
}
export async function deleteSub(f: FormData) {
  const db = await ctx(OPT)
  const id = clean(f.get('id'), 40)
  if (!UUID.test(id)) return done(OPT, 'Sous-option introuvable.', true)
  const { error } = await db.from('infra_suboptions').delete().eq('id', id)
  return done(OPT, error ? 'Suppression impossible.' : 'Sous-option supprimée.', !!error)
}

const SUI = '/admin/infogerance/suivi'
export async function saveRecurrence(f: FormData) {
  const db = await ctx(SUI)
  const id = clean(f.get('id'), 40), title = clean(f.get('title'), 160), frequency = clean(f.get('frequency'), 20), priority = clean(f.get('priority'), 12) || 'normale'
  const next_due = clean(f.get('next_due'), 10), target = clean(f.get('target'), 90), client = clean(f.get('client_id'), 40), who = clean(f.get('assigned_to'), 40)
  if (title.length < 3 || !FREQ[frequency] || !PRIORITIES[priority] || !/^\d{4}-\d{2}-\d{2}$/.test(next_due)) return done(SUI, 'Renseignez l’intitulé, la fréquence et la première date.', true)
  const [optId, subId] = target.split('|')
  let kind = 'maintenance'
  if (UUID.test(optId ?? '')) { const { data } = await db.from('infra_options').select('kind').eq('id', optId).maybeSingle(); if (data?.kind) kind = data.kind }
  const row = { title, frequency, priority, next_due, kind, client_id: UUID.test(client) ? client : null, option_id: UUID.test(optId ?? '') ? optId : null, suboption_id: UUID.test(subId ?? '') ? subId : null,
    assigned_to: UUID.test(who) ? who : null, description: clean(f.get('description'), 1000) || null, active: id ? f.get('active') === 'on' : true }
  const { error } = id && UUID.test(id) ? await db.from('infra_recurrences').update(row).eq('id', id) : await db.from('infra_recurrences').insert(row)
  if (error) return done(SUI, 'Enregistrement impossible.', true)
  return done(SUI, id ? 'Suivi mis à jour.' : 'Suivi récurrent créé.')
}
export async function toggleRecurrence(f: FormData) {
  const db = await ctx(SUI)
  const id = clean(f.get('id'), 40), on = f.get('on') === '1'
  if (!UUID.test(id)) return done(SUI, 'Suivi introuvable.', true)
  await db.from('infra_recurrences').update({ active: on }).eq('id', id)
  return done(SUI, on ? 'Suivi réactivé.' : 'Suivi mis en pause.')
}
export async function deleteRecurrence(f: FormData) {
  const db = await ctx(SUI)
  const id = clean(f.get('id'), 40)
  if (!UUID.test(id)) return done(SUI, 'Suivi introuvable.', true)
  const { error } = await db.from('infra_recurrences').delete().eq('id', id)
  return done(SUI, error ? 'Suppression impossible.' : 'Suivi supprimé. Les tickets déjà créés sont conservés.', !!error)
}
export async function runRecurrence(f: FormData) {
  const db = await ctx(SUI)
  const id = clean(f.get('id'), 40)
  if (!UUID.test(id)) return done(SUI, 'Suivi introuvable.', true)
  const { data, error } = await db.rpc('infra_recurrence_now', { p_id: id })
  if (error) return done(SUI, 'Le ticket n’a pas pu être créé.', true)
  if (data) redirect(`/admin/infogerance/${data}?ok=${encodeURIComponent('Ticket de suivi créé. Vous pouvez l’assigner.')}`)
  return done(SUI, 'Cette échéance a déjà un ticket : la prochaine date a été avancée.')
}

export async function saveKind(f: FormData) {
  const db = await ctx(OPT)
  const slug = clean(f.get('slug'), 40), label = clean(f.get('label'), 80), icon = clean(f.get('icon'), 30) || 'assistance'
  if (label.length < 2 || !['assistance', 'maintenance', 'incident', 'information', 'videosurveillance'].includes(icon)) return done(OPT, 'Indiquez un nom de type (2 caractères au moins).', true)
  const row = { label, icon, hint: clean(f.get('hint'), 200) || null, position: Number(clean(f.get('position'), 6)) || 0, active: f.get('active') === 'on' }
  if (slug) {
    const { error } = await db.from('infra_kinds').update(row).eq('slug', slug)
    return done(OPT, error ? 'Enregistrement impossible.' : 'Type de demande mis à jour.', !!error)
  }
  const base = label.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 22) || 'type'
  const { data: ex } = await db.from('infra_kinds').select('slug').like('slug', `${base}%`)
  const taken = new Set((ex ?? []).map((x) => x.slug as string))
  let key = base
  for (let i = 2; taken.has(key); i++) key = `${base}_${i}`
  const { error } = await db.from('infra_kinds').insert({ slug: key, builtin: false, ...row, active: true })
  return done(OPT, error ? 'Création impossible.' : 'Type de demande ajouté. Ajoutez maintenant ses options.', !!error)
}
export async function deleteKind(f: FormData) {
  const db = await ctx(OPT)
  const slug = clean(f.get('slug'), 40)
  const { data: k } = await db.from('infra_kinds').select('builtin').eq('slug', slug).maybeSingle()
  if (!k) return done(OPT, 'Type introuvable.', true)
  if (k.builtin) return done(OPT, 'Un type d’origine ne se supprime pas : masquez-le.', true)
  const [{ count: a }, { count: b }] = await Promise.all([
    db.from('infra_tickets').select('id', { count: 'exact', head: true }).eq('kind', slug),
    db.from('infra_options').select('id', { count: 'exact', head: true }).eq('kind', slug),
  ])
  if ((a ?? 0) > 0 || (b ?? 0) > 0) return done(OPT, 'Ce type est utilisé par des tickets ou des options : masquez-le plutôt que de le supprimer.', true)
  const { error } = await db.from('infra_kinds').delete().eq('slug', slug)
  return done(OPT, error ? 'Suppression impossible.' : 'Type supprimé.', !!error)
}
