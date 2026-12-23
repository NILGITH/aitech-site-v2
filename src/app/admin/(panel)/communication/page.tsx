import Link from 'next/link'
import { requirePerm } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { today } from '@/lib/tasks'

export const metadata = { title: 'Communication' }

export default async function Communication() {
  await requirePerm('communication.tableau')
  const db = (await sessionClient())!
  const t = today(), mois = t.slice(0, 7)
  const in7 = new Date(Date.parse(`${t}T12:00:00Z`) + 7 * 864e5).toISOString().slice(0, 10)
  const [{ data: acc }, { data: ps }, { data: imp }] = await Promise.all([
    db.from('social_accounts').select('id, name').eq('active', true).order('own', { ascending: false }).order('name'),
    db.from('social_posts').select('id, account_id, day, status, theme, networks').gte('day', `${mois}-01`).lte('day', `${mois}-31`).order('day'),
    db.from('social_imports').select('id, file_name, posts_count, created_at').order('created_at', { ascending: false }).limit(5),
  ])
  const posts = ps ?? []
  const done = (s: string) => s === 'publie' || s === 'annule'
  const late = posts.filter((p) => p.day < t && !done(p.status as string))
  const next = posts.filter((p) => p.day >= t && p.day <= in7 && !done(p.status as string))
  const name = new Map((acc ?? []).map((x) => [x.id as string, x.name as string]))
  return (
    <div className="stack" style={{ gap: 22 }}>
      <div className="a-head"><div><h1 className="h2">Communication</h1><p>Avancement du mois, retards et publications à venir.</p></div></div>
      <div className="tk-grid">{(acc ?? []).map((x) => {
        const mine = posts.filter((p) => p.account_id === x.id), ok = mine.filter((p) => p.status === 'publie').length, l = mine.filter((p) => late.includes(p)).length
        return <div key={x.id as string} className="a-card" style={{ padding: 14 }}><strong>{x.name as string}</strong>
          <p style={{ margin: '4px 0 0' }}>{ok} / {mine.length} publiées{mine.length ? ` (${Math.round((ok / mine.length) * 100)} %)` : ''}{l > 0 && <span className="tk-tag late" style={{ marginLeft: 6 }}>{l} en retard</span>}</p></div>
      })}</div>
      <section className="a-card" style={{ padding: 16 }}><h2 className="h3">À publier dans les 7 jours ({next.length})</h2>
        {next.length === 0 ? <p className="muted">Rien de prévu.</p> : <ul>{next.map((p) => <li key={p.id as string}>{new Date(`${p.day}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} · {name.get(p.account_id as string)} · {p.theme as string} <span className="muted">({p.networks as string})</span></li>)}</ul>}</section>
      <section className="a-card" style={{ padding: 16 }}><h2 className="h3">En retard ({late.length})</h2>
        {late.length === 0 ? <p className="muted">Aucun retard ce mois-ci.</p> : <ul>{late.map((p) => <li key={p.id as string}>{new Date(`${p.day}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} · {name.get(p.account_id as string)} · {p.theme as string}</li>)}</ul>}</section>
      <section className="a-card" style={{ padding: 16 }}><h2 className="h3">Derniers imports</h2>
        {(imp ?? []).length === 0 ? <p className="muted">Aucun import. <Link href="/admin/communication/calendrier">Importer un calendrier</Link></p> : <ul>{(imp ?? []).map((i) => <li key={i.id as string}>{i.file_name as string} · {i.posts_count as number} publications</li>)}</ul>}</section>
    </div>
  )
}
