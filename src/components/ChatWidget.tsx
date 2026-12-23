'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createBrowserClient } from '@supabase/ssr'
import { chatAddMembers, chatCreateGroup, chatCreateTopic, chatDirectory, chatMarkRead, chatOpenDirect, chatRoom, chatSend, chatSummary } from '@/app/chat-actions'
import { CHAT_BUCKET, CHAT_FILE_TYPES, CHAT_MAX_BYTES, CHAT_MAX_FILES, type ChatAttachment, type ChatMsg, type ChatPerson, type ChatRoom, type ChatRoomData } from '@/lib/chat'

const hm = (d: string) => new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Abidjan' })
const dayKey = (d: string) => new Date(d).toLocaleDateString('fr-CA', { timeZone: 'Africa/Abidjan' })
const dayLabel = (d: string) => new Date(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Abidjan' })
const roomName = (r: ChatRoom) => r.name || 'Discussion'
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase() || '?'

const size = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`)
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`
const VOICE_MAX = 300
function voiceMime() {
  const c = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
  return typeof MediaRecorder === 'undefined' ? '' : c.find((m) => MediaRecorder.isTypeSupported(m)) ?? ''
}
const safeName = (n: string) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80) || 'fichier'

let audio: AudioContext | null = null
/** Un navigateur n'autorise le son qu'après un premier clic ou une touche : on prépare le son à ce moment-là. */
function audioCtx() {
  try {
    if (!audio) { const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext; audio = new AC() }
    if (audio.state === 'suspended') void audio.resume()
    return audio
  } catch { return null }
}
/** Carillon de deux notes, bien audible, pour un nouveau message. */
function chime() {
  const ac = audioCtx()
  if (!ac || ac.state !== 'running') return false
  const t0 = ac.currentTime
  for (const [i, f] of [880, 1175].entries()) {
    const o = ac.createOscillator(), g = ac.createGain()
    o.type = 'triangle'; o.frequency.value = f
    g.gain.setValueAtTime(0.0001, t0 + i * 0.22); g.gain.exponentialRampToValueAtTime(0.35, t0 + i * 0.22 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.22 + 0.5)
    o.connect(g); g.connect(ac.destination); o.start(t0 + i * 0.22); o.stop(t0 + i * 0.22 + 0.55)
  }
  return true
}

export default function ChatWidget({ meId }: { meId: string }) {
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<'list' | 'room' | 'new'>('list')
  const [rooms, setRooms] = useState<ChatRoom[]>([])
  const [ready, setReady] = useState(true)
  const [active, setActive] = useState<string | null>(null)
  const [filter, setFilter] = useState('all')
  const [data, setData] = useState<ChatRoomData | null>(null)
  const [text, setText] = useState('')
  const [reply, setReply] = useState<ChatMsg | null>(null)
  const [people, setPeople] = useState<ChatPerson[]>([])
  const [tab, setTab] = useState<'direct' | 'groupe'>('direct')
  const [gname, setGname] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [topicName, setTopicName] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [addPick, setAddPick] = useState('')
  const [err, setErr] = useState('')
  const [files, setFiles] = useState<ChatAttachment[]>([])
  const [busy, setBusy] = useState(false)
  const [drag, setDrag] = useState(false)
  const dragDepth = useRef(0)
  const [rec, setRec] = useState<{ sec: number } | null>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  const recTimer = useRef<ReturnType<typeof setInterval> | null>(null)
  const recCancel = useRef(false)
  const pickRef = useRef<HTMLInputElement>(null)
  const urls = useRef(new Map<string, string>())
  const [visible, setVisible] = useState(true)
  const prevUnread = useRef(0)
  const [sound, setSound] = useState(true)
  const [locked, setLocked] = useState(false)
  const bottom = useRef<HTMLDivElement>(null)
  const stick = useRef(true)

  const refresh = useCallback(async () => {
    try { const r = await chatSummary(); setRooms(r.rooms); setReady(r.ready) } catch { /* réseau coupé : on réessaie au prochain passage */ }
  }, [])
  const load = useCallback(async () => {
    if (!active) return
    try {
      const d = await chatRoom(active, filter)
      if (d) {
        // On garde le premier lien reçu de chaque fichier : un lien qui change à chaque actualisation ferait recharger l'image ou couper la lecture d'un vocal.
        for (const m of d.messages) for (const a of m.attachments) { if (!a.url) continue; const k = urls.current.get(a.path); if (k) a.url = k; else urls.current.set(a.path, a.url) }
        setData(d)
      }
    } catch { /* idem */ }
  }, [active, filter])

  useEffect(() => { const t0 = setTimeout(refresh, 0); const t = setInterval(refresh, 5000); return () => { clearTimeout(t0); clearInterval(t) } }, [refresh])
  useEffect(() => { if (open && view === 'room') { const t0 = setTimeout(load, 0); const t = setInterval(load, 3000); return () => { clearTimeout(t0); clearInterval(t) } } }, [open, view, load])
  useEffect(() => {
    const f = () => setVisible(document.visibilityState === 'visible')
    f(); document.addEventListener('visibilitychange', f); window.addEventListener('focus', f)
    return () => { document.removeEventListener('visibilitychange', f); window.removeEventListener('focus', f) }
  }, [])

  const reading = (id: string) => open && view === 'room' && active === id && visible
  const alerts = rooms.filter((r) => r.unread > 0 && !reading(r.room_id))
  const total = rooms.reduce((s, r) => s + r.unread, 0)
  const alertTotal = alerts.reduce((s, r) => s + r.unread, 0)

  // Lecture : on marque lu dès que la discussion est ouverte et visible.
  useEffect(() => {
    const cur = rooms.find((r) => r.room_id === active)
    if (cur && cur.unread > 0 && reading(cur.room_id)) chatMarkRead(cur.room_id).then(refresh)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rooms, open, view, active, visible])

  // Son à l'arrivée d'un nouveau message, titre de l'onglet qui clignote tant qu'il reste du non lu.
  useEffect(() => { const t = setTimeout(() => { try { if (localStorage.getItem('chat-sound') === 'off') setSound(false) } catch { /* stockage indisponible */ } }, 0); return () => clearTimeout(t) }, [])
  useEffect(() => {
    const unlock = () => { audioCtx(); setLocked(false) }
    window.addEventListener('pointerdown', unlock, { once: true }); window.addEventListener('keydown', unlock, { once: true })
    return () => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock) }
  }, [])
  // Carillon à chaque nouveau message, puis rappel toutes les 12 s tant qu'il reste du non lu.
  useEffect(() => {
    const fresh = alertTotal > prevUnread.current
    prevUnread.current = alertTotal
    if (alertTotal === 0 || !sound) return
    if (fresh && !chime()) setLocked(true)
    const t = setInterval(() => { chime() }, 12000)
    return () => clearInterval(t)
  }, [alertTotal, sound])
  function toggleSound() {
    setSound((v) => { const n = !v; try { localStorage.setItem('chat-sound', n ? 'on' : 'off') } catch { /* sans importance */ } if (n) { audioCtx(); chime() } return n })
  }
  useEffect(() => {
    if (alertTotal === 0) return
    const base = document.title.replace(/^\(\d+\) ● /, '')
    let on = false
    const t = setInterval(() => { on = !on; document.title = on ? `(${alertTotal}) ● Nouveau message` : base }, 900)
    return () => { clearInterval(t); document.title = base }
  }, [alertTotal])

  useEffect(() => { if (stick.current) bottom.current?.scrollIntoView({ block: 'end' }) }, [data?.messages.length, view])

  function openRoom(id: string) { stopRec(true); setFiles([]); setActive(id); setFilter('all'); setData(null); setReply(null); setErr(''); setAdding(false); stick.current = true; setView('room'); setOpen(true) }
  const db = () => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
  async function upload(roomId: string, blob: Blob | File, name: string, type: string, extra: Partial<ChatAttachment> = {}): Promise<ChatAttachment | null> {
    const path = `${roomId}/${crypto.randomUUID()}-${safeName(name)}`
    const { error } = await db().storage.from(CHAT_BUCKET).upload(path, blob, { contentType: type, cacheControl: '31536000' })
    if (error) { setErr(`« ${name} » n’a pas pu être envoyé. Reconnectez-vous puis réessayez.`); return null }
    return { name, path, size: blob.size, type, ...extra }
  }
  async function pickFiles(list: ArrayLike<File> | null) {
    if (!list?.length || !active || rec) return
    setErr('')
    const room = active
    const todo = Array.from(list).slice(0, CHAT_MAX_FILES - files.length)
    if (list.length > todo.length) setErr(`${CHAT_MAX_FILES} fichiers au maximum par message.`)
    setBusy(true)
    const added: ChatAttachment[] = []
    for (const f of todo) {
      const type = f.type || 'application/octet-stream'
      if (f.size > CHAT_MAX_BYTES) { setErr(`« ${f.name} » dépasse 25 Mo.`); continue }
      if (!CHAT_FILE_TYPES.includes(type)) { setErr(`« ${f.name} » : type non accepté (images, PDF, Word, Excel, PowerPoint, texte, ZIP, audio).`); continue }
      const a = await upload(room, f, f.name, type)
      if (a) added.push(a)
    }
    setFiles((x) => [...x, ...added])
    setBusy(false)
    if (pickRef.current) pickRef.current.value = ''
  }
  async function send(extra: ChatAttachment[] = []) {
    const all = [...files, ...extra]
    if (!active || busy || (!text.trim() && !all.length)) return
    const topic = filter !== 'all' && filter !== 'general' ? filter : null
    const t = text; setText(''); setErr('')
    const r = await chatSend(active, topic, t, reply?.id ?? null, all)
    if (r.error) { setErr(r.error); setText(t) } else { setReply(null); setFiles([]); stick.current = true; load(); refresh() }
  }
  async function startRec() {
    setErr('')
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setErr('L’enregistrement vocal n’est pas disponible sur ce navigateur.'); return }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mime = voiceMime()
      const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
      chunks.current = []; recCancel.current = false
      mr.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data) }
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        if (recTimer.current) clearInterval(recTimer.current)
        const sec = Math.round((Date.now() - started) / 1000)
        setRec(null)
        if (recCancel.current || !chunks.current.length || !active) return
        const type = (mr.mimeType || mime || 'audio/webm').split(';')[0]
        const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm'
        const blob = new Blob(chunks.current, { type })
        if (blob.size > CHAT_MAX_BYTES) { setErr('Message vocal trop long.'); return }
        setBusy(true)
        const a = await upload(active, blob, `Message vocal.${ext}`, type, { voice: true, duration: sec })
        setBusy(false)
        if (a) await send([a])
      }
      const started = Date.now()
      mr.start(1000)
      recorder.current = mr
      setRec({ sec: 0 })
      recTimer.current = setInterval(() => {
        const sec = Math.round((Date.now() - started) / 1000)
        setRec({ sec })
        if (sec >= VOICE_MAX && mr.state !== 'inactive') mr.stop()
      }, 500)
    } catch { setErr('Micro inaccessible : autorisez-le dans le navigateur, puis réessayez.') }
  }
  function stopRec(cancel: boolean) {
    recCancel.current = cancel
    const mr = recorder.current
    if (mr && mr.state !== 'inactive') mr.stop()
    else if (recTimer.current) { clearInterval(recTimer.current); setRec(null) }
    recorder.current = null
  }
  useEffect(() => () => { recCancel.current = true; if (recorder.current?.state === 'recording') recorder.current.stop() }, [])
  async function startNew() {
    setView('new'); setErr('')
    if (!people.length) setPeople(await chatDirectory())
  }
  async function pickPerson(id: string) { const r = await chatOpenDirect(id); if (r.error) setErr(r.error); else { await refresh(); openRoom(r.id!) } }
  async function makeGroup() {
    const r = await chatCreateGroup(gname, picked)
    if (r.error) setErr(r.error); else { setGname(''); setPicked([]); await refresh(); openRoom(r.id!) }
  }
  async function makeTopic() {
    if (!active || topicName === null) return
    const r = await chatCreateTopic(active, topicName)
    if (r.error) setErr(r.error); else { setTopicName(null); setFilter(r.id!); load() }
  }
  async function addMember() {
    if (!active || !addPick) return
    const r = await chatAddMembers(active, [addPick])
    if (r.error) setErr(r.error); else { setAddPick(''); setAdding(false); load(); refresh() }
  }

  const cur = rooms.find((r) => r.room_id === active)
  const isAuto = cur?.kind === 'auto'
  const topicTitle = (id: string | null) => data?.topics.find((t) => t.id === id)?.title
  const quoted = (id: string | null) => (id ? data?.messages.find((m) => m.id === id) : undefined)
  let lastDay = ''

  return (
    <>
      {alerts.length > 0 && (
        <>
          <div className="chat-frame" aria-hidden="true" />
          <div className="chat-toasts" role="alert" aria-live="assertive">
            {alerts.slice(0, 3).map((r) => (
              <button key={r.room_id} type="button" className="chat-toast" onClick={() => openRoom(r.room_id)}>
                <span className="chat-toast-dot">{r.unread}</span>
                <span className="chat-toast-txt"><strong>{roomName(r)}</strong><span>{r.last_sender ? `${r.last_sender} : ` : ''}{(r.last_body ?? '').slice(0, 110)}</span></span>
                <span className="chat-toast-go">Lire</span>
              </button>
            ))}
            {locked && sound && <div className="chat-toast-more">Cliquez n’importe où sur la page pour activer le son.</div>}
            {alerts.length > 3 && <div className="chat-toast-more">+ {alerts.length - 3} autre{alerts.length - 3 > 1 ? 's' : ''} discussion{alerts.length - 3 > 1 ? 's' : ''} non lue{alerts.length - 3 > 1 ? 's' : ''}</div>}
          </div>
        </>
      )}

      <button type="button" className={`chat-fab${total > 0 ? ' has' : ''}`} onClick={() => setOpen((o) => !o)} aria-label={open ? 'Fermer la messagerie' : `Ouvrir la messagerie${total ? ` (${total} non lu${total > 1 ? 's' : ''})` : ''}`}>
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
        {total > 0 && <span className="chat-badge">{total > 99 ? '99+' : total}</span>}
      </button>

      {open && (
        <section className={`chat-panel${drag ? ' dragging' : ''}`} aria-label="Messagerie interne"
          onDragEnter={(e) => { if (view !== 'room' || isAuto || !e.dataTransfer.types.includes('Files')) return; e.preventDefault(); dragDepth.current++; setDrag(true) }}
          onDragOver={(e) => { if (view === 'room' && !isAuto && e.dataTransfer.types.includes('Files')) e.preventDefault() }}
          onDragLeave={() => { if (!drag) return; dragDepth.current = Math.max(0, dragDepth.current - 1); if (dragDepth.current === 0) setDrag(false) }}
          onDrop={(e) => { if (view !== 'room' || isAuto) return; e.preventDefault(); dragDepth.current = 0; setDrag(false); pickFiles(Array.from(e.dataTransfer.files)) }}>
          {drag && <div className="chat-drop" aria-hidden="true">Déposez vos fichiers pour les joindre</div>}
          <header className="chat-head">
            {view !== 'list' && <button type="button" className="chat-ic" onClick={() => { setView('list'); setErr('') }} aria-label="Retour">←</button>}
            <strong className="chat-title">
              {view === 'list' && 'Messagerie AITECH'}
              {view === 'new' && 'Nouvelle discussion'}
              {view === 'room' && (cur ? roomName(cur) : '…')}
            </strong>
            {view === 'list' && <button type="button" className="chat-ic" onClick={startNew} aria-label="Nouvelle discussion">＋</button>}
            <button type="button" className="chat-ic" onClick={toggleSound} aria-pressed={sound} aria-label={sound ? 'Couper le son des messages' : 'Activer le son des messages'} title={sound ? 'Son activé' : 'Son coupé'}>{sound ? '🔔' : '🔕'}</button>
            <button type="button" className="chat-ic" onClick={() => setOpen(false)} aria-label="Réduire">×</button>
          </header>

          {!ready && <p className="chat-empty">La messagerie n’est pas encore activée sur cette base.</p>}

          {view === 'list' && ready && (
            <div className="chat-list">
              {rooms.map((r) => (
                <button key={r.room_id} type="button" className={`chat-row${r.unread ? ' unread' : ''}`} onClick={() => openRoom(r.room_id)}>
                  <span className={`chat-av ${r.kind}`}>{r.kind === 'auto' ? '⚙' : r.kind === 'group' ? '👥' : initials(roomName(r))}</span>
                  <span className="chat-row-txt">
                    <span className="chat-row-top"><strong>{roomName(r)}</strong><em>{r.last_body ? hm(r.last_message_at) : ''}</em></span>
                    <span className="chat-row-prev">{r.last_body ? `${r.last_sender_id === meId ? 'Vous' : r.last_sender ?? ''} : ${r.last_body}` : 'Aucun message'}</span>
                  </span>
                  {r.unread > 0 && <span className="chat-count">{r.unread}</span>}
                </button>
              ))}
              {rooms.length === 0 && <p className="chat-empty">Aucune discussion. Touchez ＋ pour écrire à un collaborateur ou créer un groupe.</p>}
            </div>
          )}

          {view === 'new' && (
            <div className="chat-new">
              <div className="chat-tabs">
                <button type="button" aria-pressed={tab === 'direct'} onClick={() => setTab('direct')}>Message direct</button>
                <button type="button" aria-pressed={tab === 'groupe'} onClick={() => setTab('groupe')}>Nouveau groupe</button>
              </div>
              {tab === 'groupe' && <input className="chat-in" placeholder="Nom du groupe" value={gname} maxLength={80} onChange={(e) => setGname(e.target.value)} />}
              <div className="chat-people">
                {people.map((p) => tab === 'direct'
                  ? <button key={p.user_id} type="button" className="chat-row" onClick={() => pickPerson(p.user_id)}><span className="chat-av direct">{initials(p.name)}</span><span className="chat-row-txt"><strong>{p.name}</strong></span></button>
                  : <label key={p.user_id} className="chat-row"><input type="checkbox" checked={picked.includes(p.user_id)} onChange={(e) => setPicked((x) => e.target.checked ? [...x, p.user_id] : x.filter((i) => i !== p.user_id))} /><span className="chat-av direct">{initials(p.name)}</span><span className="chat-row-txt"><strong>{p.name}</strong></span></label>)}
                {people.length === 0 && <p className="chat-empty">Aucun autre collaborateur actif pour le moment.</p>}
              </div>
              {tab === 'groupe' && <button type="button" className="btn small" onClick={makeGroup}>Créer le groupe ({picked.length})</button>}
              {err && <p className="chat-err">{err}</p>}
            </div>
          )}

          {view === 'room' && (
            <>
              {cur?.kind === 'group' && data && (
                <div className="chat-members">
                  <span>{data.members.map((m) => m.name).join(', ')}</span>
                  {data.me_role === 'admin' && <button type="button" className="chat-link" onClick={async () => { setAdding((a) => !a); if (!people.length) setPeople(await chatDirectory()) }}>+ Ajouter</button>}
                </div>
              )}
              {adding && data && (
                <div className="chat-add">
                  <select value={addPick} onChange={(e) => setAddPick(e.target.value)} aria-label="Personne à ajouter"><option value="">Choisir…</option>{people.filter((p) => !data.members.some((m) => m.user_id === p.user_id)).map((p) => <option key={p.user_id} value={p.user_id}>{p.name}</option>)}</select>
                  <button type="button" className="btn small" onClick={addMember}>Ajouter</button>
                </div>
              )}
              {!isAuto && (
                <div className="chat-topics" role="tablist" aria-label="Sujets">
                  <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>Tout</button>
                  <button type="button" aria-pressed={filter === 'general'} onClick={() => setFilter('general')}>Général</button>
                  {data?.topics.map((t) => <button key={t.id} type="button" aria-pressed={filter === t.id} onClick={() => setFilter(t.id)}>{t.title}</button>)}
                  {topicName === null
                    ? <button type="button" className="chat-newtopic" onClick={() => setTopicName('')}>+ Sujet</button>
                    : <span className="chat-topicform"><input autoFocus placeholder="Titre du sujet" value={topicName} maxLength={80} onChange={(e) => setTopicName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') makeTopic(); if (e.key === 'Escape') setTopicName(null) }} /><button type="button" onClick={makeTopic}>OK</button></span>}
                </div>
              )}
              <div className="chat-msgs" onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60 }}>
                {data?.messages.map((m) => {
                  const mine = m.user_id === meId
                  const sep = dayKey(m.created_at) !== lastDay ? (lastDay = dayKey(m.created_at), dayLabel(m.created_at)) : null
                  const q = quoted(m.reply_to)
                  return (
                    <div key={m.id}>
                      {sep && <div className="chat-day">{sep}</div>}
                      <div className={`chat-msg${mine ? ' mine' : ''}${m.kind === 'auto' ? ' auto' : ''}`}>
                        {!mine && <span className="chat-from">{m.sender}</span>}
                        {m.topic_id && filter === 'all' && <span className="chat-tag">{topicTitle(m.topic_id)}</span>}
                        {q && <span className="chat-quote">{q.sender} : {q.body.slice(0, 80)}</span>}
                        {m.body && <span className="chat-body">{m.body}</span>}
                        {m.attachments.map((a) => a.type.startsWith('audio/')
                          ? <span key={a.path} className="chat-att">{a.url ? <audio controls preload="metadata" src={a.url} aria-label={a.voice ? 'Message vocal' : a.name} /> : <em>Lecture indisponible</em>}{a.voice ? <small>🎤 {clock(a.duration ?? 0)}</small> : <small>{a.name} · {size(a.size)}</small>}</span>
                          : a.type.startsWith('image/') && a.url
                            ? <a key={a.path} className="chat-att" href={a.url} target="_blank" rel="noopener noreferrer"><img src={a.url} alt={a.name} className="chat-img" loading="lazy" /><small>{a.name} · {size(a.size)}</small></a>
                            : <a key={a.path} className="chat-att chat-file" href={a.url} target="_blank" rel="noopener noreferrer" download={a.name}>📎 <span>{a.name}</span><small>{size(a.size)}</small></a>)}
                        <span className="chat-meta">{hm(m.created_at)}{!isAuto && <button type="button" className="chat-link" onClick={() => setReply(m)}>Répondre</button>}</span>
                      </div>
                    </div>
                  )
                })}
                {data && data.messages.length === 0 && <p className="chat-empty">{isAuto ? 'Les messages automatiques (tâches planifiées, alertes) seront conservés ici.' : 'Aucun message. Écrivez le premier.'}</p>}
                <div ref={bottom} />
              </div>
              {!isAuto && (
                <div className="chat-compose">
                  {reply && <div className="chat-replying">Réponse à {reply.sender} : {reply.body.slice(0, 60)}<button type="button" className="chat-link" onClick={() => setReply(null)}>annuler</button></div>}
                  {err && <p className="chat-err">{err}</p>}
                  {files.length > 0 && (
                    <ul className="chat-pending" aria-label="Fichiers joints">
                      {files.map((f) => <li key={f.path}>📎 {f.name} <small>({size(f.size)})</small> <button type="button" className="chat-link" onClick={() => setFiles((x) => x.filter((y) => y.path !== f.path))} aria-label={`Retirer ${f.name}`}>retirer</button></li>)}
                    </ul>
                  )}
                  {rec ? (
                    <div className="chat-recording" role="status">
                      <span className="chat-rec-dot" aria-hidden="true" /> Enregistrement {clock(rec.sec)}
                      <button type="button" className="chat-link" onClick={() => stopRec(true)}>Annuler</button>
                      <button type="button" className="btn small" onClick={() => stopRec(false)}>Envoyer</button>
                    </div>
                  ) : (
                    <div className="chat-compose-row">
                      <input ref={pickRef} type="file" multiple hidden onChange={(e) => pickFiles(e.target.files ? Array.from(e.target.files) : null)} accept={CHAT_FILE_TYPES.join(',')} />
                      <button type="button" className="chat-tool" onClick={() => pickRef.current?.click()} disabled={busy || files.length >= CHAT_MAX_FILES} aria-label="Joindre un fichier" title="Joindre un fichier">📎</button>
                      <textarea rows={2} placeholder={filter !== 'all' && filter !== 'general' ? `Message dans « ${topicTitle(filter) ?? 'sujet'} »` : 'Écrire, coller ou glisser un fichier…'} value={text} maxLength={4000} onChange={(e) => setText(e.target.value)} onPaste={(e) => {
                        const fl = Array.from(e.clipboardData.files)
                        if (!fl.length) return
                        e.preventDefault()
                        const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
                        pickFiles(fl.map((f, i) => (f.name && f.name !== 'image.png' ? f : new File([f], `Capture-${stamp}${fl.length > 1 ? `-${i + 1}` : ''}.${(f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: f.type }))))
                      }}
                        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }} />
                      {text.trim() || files.length ? <button type="button" className="btn small" onClick={() => send()} disabled={busy}>{busy ? 'Envoi…' : 'Envoyer'}</button>
                        : <button type="button" className="chat-tool" onClick={startRec} disabled={busy} aria-label="Enregistrer un message vocal" title="Message vocal">🎤</button>}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      )}
    </>
  )
}
