import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

export type DigestRow = { id: string; day: string; title: string; body: string; created_at: string }
const fr = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const at = (d: string) => new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Abidjan' })

/** Contenu Markdown produit par une tâche planifiée : aucun HTML brut accepté, liens http(s) uniquement, ouverts dans un nouvel onglet. */
export function Body({ text }: { text: string }) {
  return (
    <div className="digest-md">
      <Markdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{ a: ({ href, children }) => (href && /^https?:\/\//i.test(href) ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> : <>{children}</>) }}
      >{text}</Markdown>
    </div>
  )
}

/** Dernière synthèse affichée en entier, les précédentes repliées. */
export default function Digest({ rows, empty }: { rows: DigestRow[]; empty: string }) {
  if (!rows.length) return <div className="a-card" style={{ padding: 18 }}><p className="a-sub" style={{ whiteSpace: 'normal' }}>{empty}</p></div>
  const [last, ...older] = rows
  return (
    <div className="stack" style={{ gap: 14 }}>
      <article className="a-card" style={{ padding: '16px 20px' }}>
        <header style={{ marginBottom: 8 }}><h2 className="h3" style={{ margin: 0 }}>{last.title}</h2><span className="a-sub">Mis à jour le {fr(last.day)} à {at(last.created_at)}</span></header>
        <Body text={last.body} />
      </article>
      {older.length > 0 && <div className="a-card" style={{ padding: '6px 20px' }}>
        <strong style={{ display: 'block', padding: '12px 0 4px' }}>Précédentes</strong>
        {older.map((r) => <details key={r.id} style={{ borderTop: '1px solid var(--a-line)', padding: '10px 0' }}><summary style={{ cursor: 'pointer' }}>{r.title} <span className="a-sub">· {fr(r.day)}</span></summary><Body text={r.body} /></details>)}
      </div>}
    </div>
  )
}
