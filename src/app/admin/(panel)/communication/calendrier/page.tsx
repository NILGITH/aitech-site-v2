import { requirePerm, can, getAccess } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { importEditorial, deleteImport } from '@/app/communication-actions'
import PwField from '@/components/admin/PwField'

export const maxDuration = 60

export const metadata = { title: 'Calendrier éditorial' }

export default async function Calendrier({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requirePerm('communication.calendrier')
  const a = (await getAccess())!
  const sp = await searchParams
  const db = (await sessionClient())!
  const { data } = await db.from('social_imports').select('id, file_name, posts_count, pages, created_at').order('created_at', { ascending: false }).limit(50)
  const imports = (data ?? []) as { id: string; file_name: string; posts_count: number; pages: string[]; created_at: string }[]
  const canImport = can(a, 'communication.calendrier.importer')
  const canDelete = can(a, 'communication.calendrier.supprimer')
  return (
    <div className="stack" style={{ gap: 22 }}>
      <div className="a-head"><div><h1 className="h2">Calendrier éditorial</h1>
        <p>Importez un calendrier éditorial : le planning des publications est généré à partir du fichier. Aucun modèle à respecter.</p></div></div>
      {sp.ok && <p className="a-card" role="status" style={{ padding: 12 }}>{sp.ok}</p>}
      {sp.err && <p className="a-card" role="alert" style={{ padding: 12, borderColor: '#f87171' }}>{sp.err}</p>}
      {canImport && (
        <section className="a-card" style={{ padding: 16 }}>
          <h2 className="h3">Importer un calendrier</h2>
          <form action={importEditorial} className="tk-form">
            <div className="field"><label htmlFor="ie-f">Fichier (Excel, CSV, PDF, Word, image ou texte) *</label><input id="ie-f" name="file" type="file" required accept=".xlsx,.csv,.txt,.md,.pdf,.docx,.png,.jpg,.jpeg,.webp,.html,.eml" /></div>
            <div className="two">
              <div className="field"><label htmlFor="ie-y">Année du calendrier</label><input id="ie-y" name="year" type="number" min={2020} max={2100} defaultValue={new Date().getFullYear() + 1} /></div>
              <div className="field"><label htmlFor="ie-p">Entreprise par défaut (si le fichier n’en indique pas)</label><input id="ie-p" name="page" defaultValue="AITECH CI" /></div>
            </div>
            <p className="muted" style={{ margin: 0 }}>Un tableau avec des colonnes date, réseau et sujet est lu directement ; tout autre document est lu par l’IA. Les entreprises nouvelles sont créées automatiquement. Importer deux fois le même fichier ne crée pas de doublon. Taille maximum : 3,8 Mo.</p>
            <button className="btn" type="submit" style={{ alignSelf: 'flex-start' }}>Générer le planning</button>
          </form>
        </section>
      )}
      <section className="a-card" style={{ padding: 16 }}>
        <h2 className="h3">Imports effectués</h2>
        {imports.length === 0 ? <p className="muted">Aucun import pour le moment.</p> : (
          <div className="stack" style={{ gap: 10 }}>{imports.map((i) => (
            <div key={i.id} className="row" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between' }}>
              <div><strong>{i.file_name}</strong><p className="muted" style={{ margin: 0 }}>{new Date(i.created_at).toLocaleDateString('fr-FR')} · {i.posts_count} publication{i.posts_count > 1 ? 's' : ''} · {(i.pages ?? []).join(', ')}</p></div>
              {canDelete && (
                <form action={deleteImport} className="row" style={{ gap: 8, alignItems: 'flex-end' }}>
                  <input type="hidden" name="id" value={i.id} />
                  <PwField label="Mot de passe pour supprimer" />
                  <button className="btn small danger" type="submit">Supprimer l’import</button>
                </form>
              )}
            </div>))}</div>
        )}
        <p className="muted">Supprimer un import retire ses publications non publiées ; les publications déjà publiées sont conservées.</p>
      </section>
    </div>
  )
}
