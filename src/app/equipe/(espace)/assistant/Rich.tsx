'use client'
import { useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

type Part = { kind: 'text' | 'code'; lang: string; body: string }
function split(src: string): Part[] {
  const out: Part[] = []; const re = /```([\w+#-]*)\n([\s\S]*?)(?:```|$)/g; let last = 0; let m: RegExpExecArray | null
  while ((m = re.exec(src))) { if (m.index > last) out.push({ kind: 'text', lang: '', body: src.slice(last, m.index) }); out.push({ kind: 'code', lang: m[1].toLowerCase(), body: m[2].replace(/\n$/, '') }); last = m.index + m[0].length }
  if (last < src.length) out.push({ kind: 'text', lang: '', body: src.slice(last) })
  return out
}
const save = (name: string, blob: Blob) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click() }

function Svg({ code }: { code: string }) {
  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(code)
  function png() {
    const img = new Image(); img.onload = () => {
      const w = img.naturalWidth || 1200, h = img.naturalHeight || 800, k = Math.min(3, 2400 / Math.max(w, h))
      const c = document.createElement('canvas'); c.width = w * k; c.height = h * k
      const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height)
      c.toBlob((b) => b && save('image-ia.png', b))
    }; img.src = url
  }
  return (<div>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={url} alt="Image générée par l’IA" style={{ maxWidth: '100%', background: '#fff', border: '1px solid #e1e7f0', borderRadius: 8 }} />
    <div className="row" style={{ gap: 8, marginTop: 6 }}>
      <button type="button" className="btn small" onClick={png}>Télécharger en PNG</button>
      <button type="button" className="btn small dark" onClick={() => save('image-ia.svg', new Blob([code], { type: 'image/svg+xml' }))}>Télécharger en SVG</button>
    </div></div>)
}
const PROSE = ['', 'text', 'txt', 'plaintext', 'plain', 'markdown', 'md', 'courrier', 'lettre']
function Code({ lang, body }: { lang: string; body: string }) {
  const [ok, setOk] = useState(false)
  if (PROSE.includes(lang)) return (<div style={{ margin: '8px 0' }}>
    <pre className="letter">{body}</pre>
    <div className="row" style={{ marginTop: 6 }}><button type="button" className="btn small dark" onClick={async () => { await navigator.clipboard.writeText(body); setOk(true); setTimeout(() => setOk(false), 1500) }}>{ok ? 'Copié ✓' : 'Copier le texte'}</button></div></div>)
  return (<div style={{ border: '1px solid #1f2937', borderRadius: 8, overflow: 'hidden', margin: '6px 0' }}>
    <div className="row" style={{ justifyContent: 'space-between', background: '#1f2937', color: '#e5e7eb', padding: '4px 10px', fontSize: 13 }}>
      <span>{lang || 'code'}</span>
      <button type="button" className="btn small" onClick={async () => { await navigator.clipboard.writeText(body); setOk(true); setTimeout(() => setOk(false), 1500) }}>{ok ? 'Copié ✓' : 'Copier'}</button></div>
    <pre style={{ margin: 0, padding: 12, overflowX: 'auto', background: '#0f172a', color: '#e2e8f0', fontSize: 14, lineHeight: 1.55, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><code>{body}</code></pre></div>)
}
function Html({ code }: { code: string }) {
  const [view, setView] = useState(true)
  return (<div>
    <div className="row" style={{ gap: 8, marginBottom: 6 }}><button type="button" className="btn small" onClick={() => setView(true)}>Aperçu</button><button type="button" className="btn small dark" onClick={() => setView(false)}>Code</button>
      <button type="button" className="btn small dark" onClick={() => save('page-ia.html', new Blob([code], { type: 'text/html' }))}>Télécharger</button></div>
    {view ? <iframe title="Aperçu" sandbox="allow-scripts" srcDoc={code} style={{ width: '100%', height: 360, border: '1px solid #e1e7f0', borderRadius: 8, background: '#fff' }} /> : <Code lang="html" body={code} />}</div>)
}

/** Réponse de l’IA : texte mis en forme (Markdown), blocs de code avec bouton Copier, images SVG et pages HTML avec aperçu. */
export default function Rich({ content }: { content: string }) {
  return <>{split(content).map((p, i) => p.kind === 'text' ? <div key={i} className="md"><Markdown remarkPlugins={[remarkGfm]} components={{ a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>, table: ({ children }) => <div className="scroll"><table>{children}</table></div> }}>{p.body}</Markdown></div>
    : p.lang === 'svg' && /<svg[\s>]/i.test(p.body) && /<\/svg>/i.test(p.body) ? <Svg key={i} code={p.body} />
    : p.lang === 'html' && /<\/(html|body|div|svg)>/i.test(p.body) ? <Html key={i} code={p.body} />
    : <Code key={i} lang={p.lang} body={p.body} />)}</>
}
