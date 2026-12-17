import { requirePerm } from '@/lib/access'
import { sessionClient } from '@/lib/supabase'
import { aiStepsTemplates } from '@/app/import-actions'
import { POSTES } from '@/lib/tasks'

type T = { id: string; poste: string; title: string; freq: string; per_week: number | null; steps: string[] | null }
const FREQ: Record<string, string> = { quotidien: 'Chaque jour', semaine: 'Chaque semaine', mensuel: 'Chaque mois' }

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requirePerm('taches_equipe.reglages')
  const { ok, err } = await searchParams
  const db = (await sessionClient())!
  const { data, error } = await db.from('task_templates').select('id, poste, title, freq, per_week, steps').eq('active', true).order('poste').order('position')
  const list = (data ?? []) as T[]
  const empty = list.filter((t) => !t.steps || t.steps.length === 0).length
  return (
    <div className="stack" style={{ gap: 20 }}>
      <div>
        <h1 className="h2">Sous-tâches des tâches récurrentes</h1>
        <p className="muted">L’IA découpe chaque tâche récurrente en sous-tâches. Elles apparaissent à cocher dans « Mon espace » à chaque occurrence. Vous pouvez les corriger dans « Modèles de tâches ».</p>
      </div>
      {error && <p className="g-err">Les sous-tâches ne sont pas encore disponibles : la migration 0045 doit être appliquée dans Supabase.</p>}
      {ok && <p className="g-ok">{ok}</p>}
      {err && <p className="g-err">{err}</p>}
      <form action={aiStepsTemplates} className="a-card g-box" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
        <span><strong>{empty}</strong> modèle(s) sans sous-tâches sur {list.length}</span>
        <button className="btn small" type="submit" disabled={empty === 0}>Compléter 10 modèles avec l’IA</button>
        <small className="muted">Relancez pour continuer : l’IA traite 10 modèles à la fois.</small>
      </form>
      <div className="a-card" style={{ overflowX: 'auto' }}>
        <table className="a-table">
          <thead><tr><th>Poste</th><th>Tâche</th><th>Rythme</th><th>Sous-tâches</th><th /></tr></thead>
          <tbody>
            {list.map((t) => (
              <tr key={t.id}>
                <td>{POSTES[t.poste as keyof typeof POSTES] ?? t.poste}</td>
                <td><strong>{t.title}</strong></td>
                <td>{t.per_week ? `${t.per_week} fois par semaine` : FREQ[t.freq] ?? t.freq}</td>
                <td>{t.steps && t.steps.length ? <ol style={{ margin: 0, paddingLeft: 18 }}>{t.steps.map((s) => <li key={s}>{s}</li>)}</ol> : <span className="muted">Aucune</span>}</td>
                <td><form action={aiStepsTemplates}><input type="hidden" name="id" value={t.id} /><button className="linkbtn" type="submit">{t.steps && t.steps.length ? 'Refaire' : 'Proposer'}</button></form></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
