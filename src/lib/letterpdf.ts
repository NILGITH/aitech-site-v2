import 'server-only'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage } from 'pdf-lib'

export type LetterData = { number: string; client_name: string; recipient_name: string | null; subject: string; body: string; date: string; signed: boolean }
export type Signer = { name: string; title: string; signatureUrl: string; stampUrl: string | null }

const NAVY = rgb(0.07, 0.2, 0.4)
// Helvetica (WinAnsi) ne sait pas écrire certains espaces ni puces : on les remplace.
const clean = (s: string) => s.replace(/\r\n?/g, '\n').replace(/\t/g, '  ').replace(/[   ]/g, ' ').replace(/[•●]/g, '-').replace(/[^\x0A\x20-\x7E -ÿ‘’“”–—…€Œœ]/g, '')

async function image(doc: PDFDocument, url: string | null): Promise<PDFImage | null> {
  if (!url) return null
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(6000) })
    if (!r.ok) return null
    const buf = Buffer.from(await r.arrayBuffer())
    const isPng = buf[0] === 0x89 && buf[1] === 0x50
    const isJpg = buf[0] === 0xff && buf[1] === 0xd8
    return isPng ? await doc.embedPng(buf) : isJpg ? await doc.embedJpg(buf) : null
  } catch { return null }
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = []
  for (const para of clean(text).split('\n')) {
    if (!para.trim()) { out.push(''); continue }
    let line = ''
    for (const w of para.split(' ')) {
      const t = line ? `${line} ${w}` : w
      if (font.widthOfTextAtSize(t, size) > width && line) { out.push(line); line = w } else line = t
    }
    out.push(line)
  }
  return out
}

/** Courrier à en-tête AITECH : logo, références, destinataire, corps, puis signature et cachet si le courrier est validé. */
export async function letterPdf(l: LetterData, s: Signer): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const italic = await doc.embedFont(StandardFonts.HelveticaOblique)
  const logo = await doc.embedPng(await readFile(path.join(process.cwd(), 'public/images/logo.png')))
  const [sig, stamp] = l.signed ? await Promise.all([image(doc, s.signatureUrl || null), image(doc, s.stampUrl)]) : [null, null]
  const W = 595.28, H = 841.89, M = 56, size = 11, lh = 15.5

  const footer = (pg: ReturnType<typeof doc.addPage>) => {
    const lines = ['N° CC : 1803163U / N° RCCM : CI-ABJ-2018-A-01659 / IB : BOA CI 032 01011 005609240019 84', '(00225) 27 22 54 00 53 / 07 48 96 02 31 - infos@aitech-ci.com', 'Cocody Cité des Arts, en face de Fin’elle - www.aitech-ci.com']
    pg.drawLine({ start: { x: M, y: 70 }, end: { x: W - M, y: 70 }, thickness: 0.8, color: NAVY })
    lines.forEach((t, i) => { const c = clean(t); pg.drawText(c, { x: (W - font.widthOfTextAtSize(c, 7.5)) / 2, y: 58 - i * 10, size: 7.5, font, color: rgb(0.35, 0.4, 0.5) }) })
  }
  let page = doc.addPage([W, H])
  footer(page)
  const lw = 96, lhg = (logo.height / logo.width) * lw
  page.drawImage(logo, { x: M, y: H - M - lhg, width: lw, height: lhg })
  let y = H - M - lhg - 24
  const right = (t: string, f: PDFFont, sz: number, yy: number) => page.drawText(clean(t), { x: W - M - f.widthOfTextAtSize(clean(t), sz), y: yy, size: sz, font: f })
  right(`Abidjan, le ${l.date}`, font, size, y)
  y -= lh; right(`Réf. : ${l.number}`, font, 9.5, y)
  y -= lh * 2
  const dest = [l.recipient_name, l.client_name].filter(Boolean) as string[]
  for (const d of dest) { page.drawText(clean(d), { x: W - M - 220, y, size, font: bold }); y -= lh }
  y -= lh
  const subj = wrap(`Objet : ${l.subject}`, bold, size, W - 2 * M)
  for (const t of subj) { page.drawText(t, { x: M, y, size, font: bold, color: NAVY }); y -= lh }
  y -= lh * 0.6

  const ensure = (need: number) => { if (y - need < 90) { page = doc.addPage([W, H]); footer(page); y = H - M } }
  for (const t of wrap(l.body, font, size, W - 2 * M)) { ensure(lh); if (t) page.drawText(t, { x: M, y, size, font }); y -= lh }

  ensure(150)
  y -= lh
  page.drawText(clean(s.title), { x: M, y, size, font: bold }); y -= 6
  if (l.signed) {
    const top = y
    if (sig) { const w = 120, h = (sig.height / sig.width) * w; page.drawImage(sig, { x: M, y: y - h, width: w, height: h }); }
    if (stamp) { const w = 105, h = (stamp.height / stamp.width) * w; page.drawImage(stamp, { x: M + 110, y: top - h + 8, width: w, height: h, opacity: 0.92 }) }
    y -= Math.max(sig ? (sig.height / sig.width) * 120 : 0, stamp ? (stamp.height / stamp.width) * 105 - 8 : 0, 40) + 8
  } else {
    page.drawText('(Courrier en attente de validation : signature et cachet apposés après approbation)', { x: M, y: y - 16, size: 8.5, font: italic, color: rgb(0.6, 0.3, 0.1) }); y -= 40
  }
  page.drawText(clean(s.name), { x: M, y, size, font: bold })
  return doc.save()
}
