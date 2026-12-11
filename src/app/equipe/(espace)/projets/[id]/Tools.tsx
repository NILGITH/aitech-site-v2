'use client'
import { useState } from 'react'
import { createBrowserClient } from '@supabase/ssr'
import { readSheet } from 'read-excel-file/browser'
import { addProjectTasks, extractTasks, fileLink, registerProjectFile, type ProjTask } from '@/app/projects-actions'

type Person = { id: string; name: string; email: string }
type FileRow = { id: string; name: string; kind: string; created_at: string }

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()
function toIso(v: unknown): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  const s = String(v ?? '').trim()
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return ''
}
function parseCsv(text: string): string[][] {
  const sep = (text.split('\n')[0].match(/;/g) ?? []).length >= (text.split('\n')[0].match(/,/g) ?? []).length ? ';' : ','
  const rows: string[][] = []; let row: string[] = []; let cur = ''; let q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++ } else q = false } else cur += c }
    else if (c === '"') q = true
    else if (c === sep) { row.push(cur); cur = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = '' }
    else cur += c
  }
  if (cur || row.length) { row.push(cur); rows.push(row) }
  return rows
}

export default function Tools({ projectId, files, people, boss }: { projectId: string; files: FileRow[]; people: Person[]; boss: boolean }) {
  const [msg, setMsg] = useState<{ text: string; err?: boolean }>({ text: '' })
  const [draft, setDraft] = useState<ProjTask[]>([])
  const [busy, setBusy] = useState(false)

  async function upload(e: React.ChangeEvent<HTMLInputElement>, kind: string) {
    const file = e.target.files?.[0]; e.target.value = ''
    if (!file) return
    if (file.size > 20 * 1024 * 1024) return setMsg({ text: 'Fichier trop lourd : 20 Mo maximum.', err: true })
    setBusy(true); setMsg({ text: 'Envoi du fichier…' })
    const db = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
    const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '')
    const path = `${projectId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
    const { error } = await db.storage.from('projets').upload(path, file, { contentType: file.type || 'application/octet-stream' })
    if (error) { setBusy(false); return setMsg({ text: "Le fichier n'a pas pu être envoyé (format ou droits).", err: true }) }
    const r = await registerProjectFile(projectId, path, file.name, file.size, kind)
    setBusy(false); setMsg({ text: r.message, err: !r.ok }); if (r.ok) location.reload()
  }

  async function importSheet(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; e.target.value = ''
    if (!file) return
    setBusy(true); setMsg({ text: 'Lecture du fichier…' })
    try {
      const rows: unknown[][] = /\.csv$|\.txt$/i.test(file.name) ? parseCsv(await file.text()) : (await readSheet(file)) as unknown[][]
      const head = (rows[0] ?? []).map((h) => norm(String(h ?? '')))
      const col = (...k: string[]) => head.findIndex((h) => k.some((x) => h.includes(x)))
      const ci = { t: col('tache', 'titre', 'task'), s: col('debut', 'start'), d: col('fin', 'echeance', 'due', 'end'), r: col('responsable', 'assign', 'resp') }
      if (ci.t < 0) { setBusy(false); return setMsg({ text: 'Colonne « Tâche » introuvable. Utilisez le modèle à télécharger.', err: true }) }
      const out: ProjTask[] = []
      for (const row of rows.slice(1)) {
        const title = String(row[ci.t] ?? '').trim(); if (!title) continue
        const who = ci.r >= 0 ? norm(String(row[ci.r] ?? '')) : ''
        const p = who ? people.find((x) => norm(x.name) === who || norm(x.email) === who || norm(x.name).includes(who)) : undefined
        out.push({ title, starts: ci.s >= 0 ? toIso(row[ci.s]) : '', due: ci.d >= 0 ? toIso(row[ci.d]) : '', assignee: p?.id ?? '' })
      }
      setDraft(out); setMsg({ text: out.length ? `${out.length} tâches lues. Vérifiez puis validez.` : 'Aucune ligne de tâche trouvée.', err: !out.length })
    } catch { setMsg({ text: 'Fichier illisible (Excel .xlsx ou CSV attendu).', err: true }) }
    setBusy(false)
  }

  function template() {
    const csv = '﻿Tâche;Date de début;Date de fin;Responsable (facultatif)\r\nMaquette des écrans;2026-12-14;2026-12-18;\r\nAPI d’authentification;2026-12-17;2026-12-24;\r\n'
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = 'modele_taches_projet.csv'; a.click()
  }

  async function analyse(id: string) {
    setBusy(true); setMsg({ text: 'Claude lit le cahier des charges… (jusqu’à une minute)' })
    const r = await extractTasks(id); setBusy(false)
    setMsg({ text: r.message, err: !r.ok }); if (r.tasks) setDraft(r.tasks)
  }
  async function open(id: string) { const u = await fileLink(id); if (u) window.open(u, '_blank') }
  async function validate() {
    setBusy(true); const r = await addProjectTasks(projectId, draft.filter((t) => t.title.trim())); setBusy(false)
    setMsg({ text: r.message, err: !r.ok }); if (r.ok) { setDraft([]); setTimeout(() => location.reload(), 900) }
  }
  const upd = (i: number, k: keyof ProjTask, v: string) => setDraft((d) => d.map((t, j) => (j === i ? { ...t, [k]: v } : t)))

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="a-card" style={{ padding: 14 }}>
        <h2 className="h3">Cahier des charges et fichiers</h2>
        <ul>{files.map((f) => (
          <li key={f.id}>{f.name} <small>({f.kind})</small>{' '}
            <button type="button" className="btn small dark" onClick={() => open(f.id)}>Ouvrir</button>{' '}
            {f.kind === 'cahier' && <button type="button" className="btn small" disabled={busy} onClick={() => analyse(f.id)}>Extraire les tâches avec Claude</button>}</li>))}
          {!files.length && <li>Aucun fichier. Déposez le cahier des charges (PDF ou Word).</li>}</ul>
        <div className="field"><label htmlFor="up1">Ajouter le cahier des charges (PDF ou Word)</label><input id="up1" type="file" accept=".pdf,.docx,.doc,.txt,.md" disabled={busy} onChange={(e) => upload(e, 'cahier')} /></div>
      </div>
      <div className="a-card" style={{ padding: 14 }}>
        <h2 className="h3">Importer la liste des tâches avec les dates</h2>
        <p>Fichier Excel (.xlsx) ou CSV avec les colonnes : Tâche, Date de début, Date de fin{boss ? ', Responsable (nom ou e-mail, facultatif)' : ''}. <button type="button" className="btn small dark" onClick={template}>Télécharger le modèle</button></p>
        <div className="field"><label htmlFor="up2">Fichier de tâches</label><input id="up2" type="file" accept=".xlsx,.csv,.txt" disabled={busy} onChange={importSheet} /></div>
        <button type="button" className="btn small dark" onClick={() => setDraft((d) => [...d, { title: '', starts: '', due: '', assignee: '' }])}>+ Saisir une tâche à la main</button>
      </div>
      {msg.text && <p role="status" className={`notice${msg.err ? ' err' : ''}`}>{msg.text}</p>}
      {draft.length > 0 && (
        <div className="a-card" style={{ padding: 14 }}>
          <h2 className="h3">À valider ({draft.length})</h2>
          <div className="scroll"><table className="a-table"><thead><tr><th>Tâche</th><th>Début</th><th>Fin</th>{boss && <th>Responsable</th>}<th /></tr></thead><tbody>
            {draft.map((t, i) => (<tr key={i}>
              <td><input value={t.title} onChange={(e) => upd(i, 'title', e.target.value)} maxLength={160} aria-label="Tâche" style={{ width: '100%', minWidth: 220 }} /></td>
              <td><input type="date" value={t.starts ?? ''} onChange={(e) => upd(i, 'starts', e.target.value)} aria-label="Début" /></td>
              <td><input type="date" value={t.due ?? ''} onChange={(e) => upd(i, 'due', e.target.value)} aria-label="Fin" /></td>
              {boss && <td><select value={t.assignee ?? ''} onChange={(e) => upd(i, 'assignee', e.target.value)} aria-label="Responsable"><option value="">Moi</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></td>}
              <td><button type="button" className="btn small dark" onClick={() => setDraft((d) => d.filter((_, j) => j !== i))}>Retirer</button></td></tr>))}
          </tbody></table></div>
          <button type="button" className="btn" disabled={busy} onClick={validate} style={{ marginTop: 10 }}>Valider et créer les tâches</button>
        </div>
      )}
    </div>
  )
}
