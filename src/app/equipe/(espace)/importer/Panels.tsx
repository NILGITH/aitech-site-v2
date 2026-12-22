'use client'
import { useActionState, useState } from 'react'
import { readSheet } from 'read-excel-file/browser'
import { aiTasksFromInput, connectMail, disconnectMail, importMyTasks, readMail, type Proposal, type Row } from '@/app/import-actions'
import type { FormState } from '@/app/actions'

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()
function toIso(v: unknown): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  const s = String(v ?? '').trim()
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return ''
}
function parseCsv(text: string): string[][] {
  const first = text.split('\n')[0]; const sep = (first.match(/;/g) ?? []).length >= (first.match(/,/g) ?? []).length ? ';' : ','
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

export function ImportFile() {
  const [draft, setDraft] = useState<Row[]>([]); const [msg, setMsg] = useState<{ t: string; err?: boolean }>({ t: '' }); const [busy, setBusy] = useState(false)
  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; e.target.value = ''; if (!file) return
    setBusy(true); setMsg({ t: 'Lecture du fichier…' })
    try {
      const rows: unknown[][] = /\.(csv|txt)$/i.test(file.name) ? parseCsv(await file.text()) : (await readSheet(file)) as unknown[][]
      const head = (rows[0] ?? []).map((h) => norm(String(h ?? '')))
      const col = (...k: string[]) => head.findIndex((h) => k.some((x) => h.includes(x)))
      const ci = { t: col('tache', 'titre', 'task', 'action'), s: col('debut', 'start'), d: col('fin', 'echeance', 'due', 'end'), n: col('detail', 'descr', 'note') }
      if (ci.t < 0) { setBusy(false); return setMsg({ t: 'Colonne « Tâche » introuvable. Téléchargez le modèle.', err: true }) }
      const out: Row[] = []
      for (const r of rows.slice(1)) { const title = String(r[ci.t] ?? '').trim(); if (title) out.push({ title, starts: ci.s >= 0 ? toIso(r[ci.s]) : '', due: ci.d >= 0 ? toIso(r[ci.d]) : '', detail: ci.n >= 0 ? String(r[ci.n] ?? '') : '' }) }
      setDraft(out); setMsg({ t: out.length ? `${out.length} tâches lues. Vérifiez puis validez.` : 'Aucune tâche trouvée.', err: !out.length })
    } catch { setMsg({ t: 'Fichier illisible (Excel .xlsx ou CSV attendu).', err: true }) }
    setBusy(false)
  }
  function template() {
    const csv = '﻿Tâche;Date de début;Date de fin;Détail (facultatif)\r\nPréparer la maquette du site client;2026-12-15;2026-12-18;Version mobile incluse\r\nRelancer le client pour le devis;2026-12-16;2026-12-16;\r\n'
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = 'modele_mes_taches.csv'; a.click()
  }
  const upd = (i: number, k: keyof Row, v: string) => setDraft((d) => d.map((t, j) => (j === i ? { ...t, [k]: v } : t)))
  async function ok() { setBusy(true); const r = await importMyTasks(draft); setBusy(false); setMsg({ t: r.message, err: !r.ok }); if (r.ok) setDraft([]) }
  return (
    <section className="a-card" style={{ padding: 14 }}>
      <h2 className="h3">Importer mes tâches depuis un fichier Excel ou CSV</h2>
      <p>Colonnes : Tâche, Date de début, Date de fin, Détail (facultatif). Les tâches arrivent dans votre journée, à partir du 14 décembre 2026, jamais un week-end. <button type="button" className="btn small dark" onClick={template}>Télécharger le modèle</button></p>
      <div className="field"><label htmlFor="imp">Fichier de tâches (.xlsx ou .csv)</label><input id="imp" type="file" accept=".xlsx,.csv,.txt" disabled={busy} onChange={pick} /></div>
      {msg.t && <p role="status" className={`notice${msg.err ? ' err' : ''}`}>{msg.t}</p>}
      {draft.length > 0 && (<><div className="scroll"><table className="a-table"><thead><tr><th>Tâche</th><th>Début</th><th>Fin</th><th /></tr></thead><tbody>
        {draft.map((t, i) => (<tr key={i}><td><input value={t.title} onChange={(e) => upd(i, 'title', e.target.value)} maxLength={200} aria-label="Tâche" style={{ width: '100%', minWidth: 220 }} /></td>
          <td><input type="date" value={t.starts ?? ''} onChange={(e) => upd(i, 'starts', e.target.value)} aria-label="Début" /></td>
          <td><input type="date" value={t.due ?? ''} onChange={(e) => upd(i, 'due', e.target.value)} aria-label="Fin" /></td>
          <td><button type="button" className="btn small dark" onClick={() => setDraft((d) => d.filter((_, j) => j !== i))}>Retirer</button></td></tr>))}
      </tbody></table></div><button type="button" className="btn" disabled={busy} onClick={ok} style={{ marginTop: 10 }}>Ajouter ces tâches à ma journée</button></>)}
    </section>
  )
}

export function AiDocPanel() {
  const [text, setText] = useState(''); const [file, setFile] = useState<File | null>(null)
  const [items, setItems] = useState<Proposal[]>([]); const [sel, setSel] = useState<Record<string, boolean>>({})
  const [msg, setMsg] = useState<{ t: string; err?: boolean }>({ t: '' }); const [busy, setBusy] = useState(false)
  async function run() {
    if (file && file.size > 3.8 * 1024 * 1024) return setMsg({ t: 'Fichier trop lourd (3,8 Mo maximum).', err: true })
    setBusy(true); setMsg({ t: 'L’IA lit le contenu… (jusqu’à une minute)' })
    const fd = new FormData(); fd.set('text', text); if (file) fd.set('file', file)
    const r = await aiTasksFromInput(fd); setBusy(false); setMsg({ t: r.message, err: !r.ok })
    const it = r.items ?? []; setItems(it); setSel(Object.fromEntries(it.map((x) => [x.uid, true])))
  }
  const upd = (i: number, k: 'title' | 'due', v: string) => setItems((d) => d.map((t, j) => (j === i ? { ...t, [k]: v } : t)))
  async function add() {
    setBusy(true); const r = await importMyTasks(items.filter((x) => sel[x.uid]).map((x) => ({ title: x.title, detail: x.detail, due: x.due })))
    setBusy(false); setMsg({ t: r.message, err: !r.ok }); if (r.ok) { setItems([]); setText(''); setFile(null) }
  }
  return (
    <section className="a-card" style={{ padding: 14 }}>
      <h2 className="h3">Générer des tâches avec l’IA à partir d’un document ou d’un e-mail</h2>
      <p className="muted">Aucune configuration : collez le texte d’un e-mail Outlook, d’un compte rendu ou d’un cahier des charges, ou déposez un document (PDF, Word, e-mail .eml, texte). L’IA propose des tâches ; rien n’est créé sans votre validation et le contenu n’est pas conservé.</p>
      <div className="field"><label htmlFor="ai-text">Texte à analyser</label><textarea id="ai-text" rows={6} value={text} onChange={(e) => setText(e.target.value)} maxLength={60000} placeholder="Collez ici un e-mail, un compte rendu de réunion, une demande client…" disabled={busy} /></div>
      <div className="field"><label htmlFor="ai-file">ou un document (PDF, .docx, .eml, .txt — 3,8 Mo maximum)</label><input id="ai-file" type="file" accept=".pdf,.docx,.eml,.txt,.md,.html,.csv" disabled={busy} onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
      <button type="button" className="btn" disabled={busy || (!file && text.trim().length < 15)} onClick={run}>Générer les tâches avec l’IA</button>
      {msg.t && <p role="status" className={`notice${msg.err ? ' err' : ''}`}>{msg.t}</p>}
      {items.length > 0 && (<><div className="scroll"><table className="a-table"><thead><tr><th /><th>Tâche proposée</th><th>Échéance</th></tr></thead><tbody>
        {items.map((x, i) => (<tr key={x.uid}><td><input type="checkbox" checked={!!sel[x.uid]} onChange={(e) => setSel((s) => ({ ...s, [x.uid]: e.target.checked }))} aria-label="Retenir" /></td>
          <td><input value={x.title} onChange={(e) => upd(i, 'title', e.target.value)} style={{ width: '100%', minWidth: 240 }} aria-label="Tâche" /><br /><small>{x.detail}</small></td>
          <td><input type="date" value={x.due} onChange={(e) => upd(i, 'due', e.target.value)} aria-label="Échéance" /></td></tr>))}
      </tbody></table></div><button type="button" className="btn" disabled={busy} onClick={add} style={{ marginTop: 10 }}>Ajouter les tâches cochées à ma journée</button></>)}
    </section>
  )
}

const init: FormState = { ok: false, message: '' }
export function MailPanel({ account, msReady, msStatus }: { account: { email: string; host: string; provider: string; last_sync: string | null } | null; msReady: boolean; msStatus?: string }) {
  const [res, action, pending] = useActionState(connectMail, init)
  const [items, setItems] = useState<Proposal[]>([]); const [sel, setSel] = useState<Record<string, boolean>>({})
  const [msg, setMsg] = useState<{ t: string; err?: boolean }>({ t: '' }); const [busy, setBusy] = useState(false)
  async function read() { setBusy(true); setMsg({ t: 'Lecture des e-mails et analyse par l’IA… (jusqu’à une minute)' }); const r = await readMail(); setBusy(false); setMsg({ t: r.message, err: !r.ok }); const it = r.items ?? []; setItems(it); setSel(Object.fromEntries(it.map((x) => [x.uid, true]))) }
  const upd = (i: number, k: 'title' | 'due', v: string) => setItems((d) => d.map((t, j) => (j === i ? { ...t, [k]: v } : t)))
  async function add() {
    setBusy(true); const r = await importMyTasks(items.filter((x) => sel[x.uid]).map((x) => ({ title: x.title, detail: `${x.detail}\nE-mail de ${x.from} · ${x.subject}`.trim(), due: x.due, ref: x.uid, mail: { from: x.from, subject: x.subject, text: x.text ?? '' } })), 'mail')
    setBusy(false); setMsg({ t: r.message, err: !r.ok }); if (r.ok) setItems([])
  }
  return (
    <section className="a-card" style={{ padding: 14 }}>
      <h2 className="h3">Générer des tâches à partir de mes e-mails</h2>
      {account ? (
        <>
          <p>Boîte connectée : <strong>{account.email}</strong> ({account.provider === 'microsoft' ? 'Microsoft 365' : account.host}){account.last_sync ? ` · dernière lecture ${new Date(account.last_sync).toLocaleString('fr-FR', { timeZone: 'Africa/Abidjan' })}` : ''}</p>
          <p className="muted">L’IA lit vos e-mails des 7 derniers jours, ne garde que ceux qui demandent une action et vous propose des tâches. Rien n’est créé sans votre validation. Vos e-mails ne sont pas conservés.</p>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn" disabled={busy} onClick={read}>Lire mes e-mails et proposer des tâches</button>
            <form action={disconnectMail}><button className="btn small dark" type="submit">Déconnecter la boîte</button></form>
          </div>
          {msg.t && <p role="status" className={`notice${msg.err ? ' err' : ''}`}>{msg.t}</p>}
          {items.length > 0 && (<><div className="scroll"><table className="a-table"><thead><tr><th /><th>Tâche proposée</th><th>Échéance</th><th>E-mail</th></tr></thead><tbody>
            {items.map((x, i) => (<tr key={x.uid}><td><input type="checkbox" checked={!!sel[x.uid]} onChange={(e) => setSel((s) => ({ ...s, [x.uid]: e.target.checked }))} aria-label="Retenir" /></td>
              <td><input value={x.title} onChange={(e) => upd(i, 'title', e.target.value)} style={{ width: '100%', minWidth: 240 }} aria-label="Tâche" /><br /><small>{x.detail}</small></td>
              <td><input type="date" value={x.due} onChange={(e) => upd(i, 'due', e.target.value)} aria-label="Échéance" /></td>
              <td><small>{x.from}<br />{x.subject}</small></td></tr>))}
          </tbody></table></div><button type="button" className="btn" disabled={busy} onClick={add} style={{ marginTop: 10 }}>Créer les tâches cochées</button></>)}
        </>
      ) : (
        <div className="stack" style={{ gap: 12 }}>
          {msStatus && <p role="status" className={`notice${msStatus === 'ok' ? '' : ' err'}`}>{({ ok: 'Compte Microsoft connecté.', refuse: 'Connexion Microsoft refusée ou expirée. Réessayez.', echec: 'La connexion Microsoft a échoué. Réessayez ou prévenez la direction.', 'non-configure': 'La connexion Microsoft n’est pas encore configurée par la direction.' } as Record<string, string>)[msStatus] ?? ''}</p>}
          <p><a className={`btn${msReady ? '' : ' small dark'}`} href="/api/ms/connect" aria-disabled={!msReady}>Se connecter avec mon compte Microsoft (Outlook / Microsoft 365)</a>{!msReady && <span className="muted"> · à activer par la direction (voir Paramètres › Assistance IA)</span>}</p>
          <details><summary>Autre messagerie (Gmail, etc.) : connexion IMAP</summary>
        <form action={action} className="tk-form" style={{ border: 0, maxWidth: 560 }}>
          <p>Connectez votre boîte par IMAP avec un <strong>mot de passe d’application</strong> (Gmail : Compte Google › Sécurité › Mots de passe d’application ; Outlook/Microsoft 365 : mot de passe d’application ou IMAP activé). Il est chiffré et jamais affiché.</p>
          <div className="field"><label htmlFor="m-email">Adresse e-mail</label><input id="m-email" name="email" type="email" required autoComplete="off" /></div>
          <div className="field"><label htmlFor="m-host">Serveur IMAP</label><input id="m-host" name="host" required placeholder="imap.gmail.com ou outlook.office365.com" autoComplete="off" /></div>
          <div className="field"><label htmlFor="m-user">Identifiant (si différent de l’adresse)</label><input id="m-user" name="username" autoComplete="off" /></div>
          <div className="field"><label htmlFor="m-pass">Mot de passe d’application</label><input id="m-pass" name="password" type="password" required autoComplete="new-password" /></div>
          {res.message && <p role="status" className={`notice${res.ok ? '' : ' err'}`}>{res.message}</p>}
          <button className="btn" type="submit" disabled={pending} style={{ alignSelf: 'flex-start' }}>{pending ? 'Test de connexion…' : 'Connecter ma boîte'}</button>
        </form></details></div>
      )}
    </section>
  )
}
