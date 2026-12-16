import 'server-only'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import fontkit from '@pdf-lib/fontkit'
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage } from 'pdf-lib'

export type LetterData = { number: string; client_name: string; recipient_name: string | null; subject: string; body: string; date: string; signed: boolean; ref: string; tag: string }
export type Signer = { name: string; title: string; signatureUrl: string; stampUrl: string | null }

// Charte AITECH (identique aux devis) : bleu nuit, bleu, or.
export const NAVY = rgb(0x12 / 255, 0x31 / 255, 0x5a / 255)
export const BLUE = rgb(0x1f / 255, 0x78 / 255, 0xb4 / 255)
export const GOLD = rgb(0xd4 / 255, 0xa2 / 255, 0x3a / 255)
// Helvetica (WinAnsi) ne sait pas écrire certains espaces ni puces : on les remplace.
export const clean = (s: string) => s.replace(/\r\n?/g, '\n').replace(/\t/g, '  ').replace(/[   ]/g, ' ').replace(/[•●]/g, '-').replace(/[^\x0A\x20-\x7E -ÿ‘’“”–—…€Œœ]/g, '')

export async function image(doc: PDFDocument, url: string | null): Promise<PDFImage | null> {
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

export type Ln = { t: string; last: boolean }
export function wrap(text: string, font: PDFFont, size: number, width: number): Ln[] {
  const out: Ln[] = []
  for (const para of clean(text).split('\n')) {
    if (!para.trim()) { out.push({ t: '', last: true }); continue }
    let line = ''
    for (const w of para.split(' ').filter(Boolean)) {
      const t = line ? `${line} ${w}` : w
      if (font.widthOfTextAtSize(t, size) > width && line) { out.push({ t: line, last: false }); line = w } else line = t
    }
    out.push({ t: line, last: true })
  }
  return out
}

export async function letterPdf(l: LetterData, s: Signer): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  // Corps du courrier en Lora (serif) ; en-tête, références et pied de page restent en Helvetica (charte).
  const fontFile = (n: string) => readFile(path.join(process.cwd(), 'public/fonts', n))
  const [font, bold, boldItalic] = await Promise.all([fontFile('lora-400.woff'), fontFile('lora-700.woff'), fontFile('lora-700-italic.woff')].map(async (b) => doc.embedFont(await b, { subset: true })))
  const hv = await doc.embedFont(StandardFonts.Helvetica)
  const hvBold = await doc.embedFont(StandardFonts.HelveticaBold)
  const hvItalic = await doc.embedFont(StandardFonts.HelveticaOblique)
  const logo = await doc.embedPng(await readFile(path.join(process.cwd(), 'public/images/logo.png')))
  const [sig, stamp] = l.signed ? await Promise.all([image(doc, s.signatureUrl || null), image(doc, s.stampUrl)]) : [null, null]
  const W = 595.28, H = 841.89, M = 60, size = 13.5, lh = 19.5
  const TXT = rgb(0.15, 0.16, 0.18)

  // Pied de page : bandeau bleu nuit avec filet or, comme les devis.
  const footer = (pg: ReturnType<typeof doc.addPage>) => {
    const lines = ['N° CC : 1803163U  |  N° RCCM : CI-ABJ-2018-A-01659  |  IB : BOA CI 032 01011 005609240019 84', '(00225) 27 22 54 00 53 / 07 48 96 02 31  -  infos@aitech-ci.com', 'Cocody Cité des Arts, en face de Fin’elle  -  www.aitech-ci.com']
    pg.drawRectangle({ x: 0, y: 0, width: W, height: 54, color: NAVY })
    pg.drawRectangle({ x: 0, y: 54, width: W, height: 2.5, color: GOLD })
    lines.forEach((t, i) => { const c = clean(t); pg.drawText(c, { x: (W - hv.widthOfTextAtSize(c, 7.4)) / 2, y: 38 - i * 11, size: 7.4, font: hv, color: rgb(1, 1, 1) }) })
  }
  let page = doc.addPage([W, H])
  footer(page)
  const lw = 104, lhg = (logo.height / logo.width) * lw
  page.drawImage(logo, { x: M, y: H - 44 - lhg, width: lw, height: lhg })
  const tag = l.tag.toUpperCase()
  page.drawText(clean(tag), { x: W - M - hvBold.widthOfTextAtSize(clean(tag), 12), y: H - 44 - lhg + 6, size: 12, font: hvBold, color: BLUE })
  page.drawLine({ start: { x: M, y: H - 54 - lhg }, end: { x: W - M, y: H - 54 - lhg }, thickness: 1.2, color: BLUE })
  let y = H - 54 - lhg - 30
  const right = (t: string, f: PDFFont, sz: number, yy: number, col = TXT) => page.drawText(clean(t), { x: W - M - f.widthOfTextAtSize(clean(t), sz), y: yy, size: sz, font: f, color: col })
  right(`Abidjan, le ${l.date}`, font, 12, y)
  y -= lh; right(`Réf : ${l.ref}`, hvBold, 9.5, y, BLUE)
  y -= lh * 1.8
  const dest = [l.recipient_name, l.client_name].filter(Boolean) as string[]
  for (const d of dest) { page.drawText(clean(d), { x: W - M - 230, y, size: size - 0.5, font: bold, color: NAVY }); y -= lh }
  y -= lh * 0.8
  // Objet : barre or à gauche, texte bleu nuit en gras.
  const subj = wrap(`Objet : ${l.subject}`, boldItalic, size, W - 2 * M - 12)
  const objH = subj.length * lh
  page.drawRectangle({ x: M, y: y - objH + lh - 4, width: 3, height: objH, color: GOLD })
  for (const t of subj) { page.drawText(t.t, { x: M + 12, y, size, font: boldItalic, color: NAVY }); y -= lh }
  y -= lh * 0.9

  const ensure = (need: number) => { if (y - need < 80) { page = doc.addPage([W, H]); footer(page); page.drawText(clean(`AITECH CÔTE D’IVOIRE  -  ${l.ref}`), { x: M, y: H - 36, size: 7.5, font: hvBold, color: BLUE }); page.drawLine({ start: { x: M, y: H - 42 }, end: { x: W - M, y: H - 42 }, thickness: 0.6, color: BLUE }); y = H - 70 } }
  // Corps justifié (aligné à gauche et à droite) ; la dernière ligne de chaque paragraphe reste à gauche.
  const bw = W - 2 * M
  const spaceW = font.widthOfTextAtSize(' ', size)
  for (const ln of wrap(l.body, font, size, bw)) {
    ensure(lh)
    if (!ln.t) { y -= lh * 0.7; continue }
    const words = ln.t.split(' ')
    const wsum = words.reduce((a, w) => a + font.widthOfTextAtSize(w, size), 0)
    const gap = words.length > 1 ? (bw - wsum) / (words.length - 1) : spaceW
    if (ln.last || words.length < 2 || gap > spaceW * 4.6) page.drawText(ln.t, { x: M, y, size, font, color: TXT })
    else { let x = M; for (const w of words) { page.drawText(w, { x, y, size, font, color: TXT }); x += font.widthOfTextAtSize(w, size) + gap } }
    y -= lh
  }

  // Signature à droite : fonction, signature + cachet, nom.
  ensure(l.signed ? 200 : 100)
  y -= lh * 1.2
  const bx = W - M - 215
  page.drawText(clean(s.title), { x: bx, y, size, font: bold, color: NAVY }); y -= 8
  if (l.signed) {
    const top = y
    const sk = sig ? Math.min(150 / sig.width, 80 / sig.height) : 0, sh = sig ? sig.height * sk : 0, sw = sig ? sig.width * sk : 0
    const tk = stamp ? Math.min(200 / stamp.width, 125 / stamp.height) : 0, th = stamp ? stamp.height * tk : 0, tw = stamp ? stamp.width * tk : 0
    if (sig) page.drawImage(sig, { x: bx + 215 - sw - 10, y: top - sh, width: sw, height: sh })
    if (stamp) page.drawImage(stamp, { x: bx - 4, y: top - th + 6, width: tw, height: th, opacity: 0.92 })
    y -= Math.max(sh, th - 6, 44) + 8
  } else {
    page.drawText('(En attente de validation : signature et cachet', { x: bx - 20, y: y - 14, size: 8, font: hvItalic, color: rgb(0.6, 0.3, 0.1) })
    page.drawText('apposés après approbation du DG)', { x: bx - 20, y: y - 24, size: 8, font: hvItalic, color: rgb(0.6, 0.3, 0.1) }); y -= 52
  }
  page.drawText(clean(s.name), { x: bx, y, size, font: bold, color: TXT })
  // Numérotation des pages.
  const pages = doc.getPages()
  if (pages.length > 1) pages.forEach((pg, i) => { const t = `Page ${i + 1} / ${pages.length}`; pg.drawText(t, { x: W - M - hv.widthOfTextAtSize(t, 7.5), y: 62, size: 7.5, font: hv, color: rgb(0.45, 0.5, 0.58) }) })
  return doc.save()
}
