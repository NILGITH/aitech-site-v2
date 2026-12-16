import 'server-only'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import { BLUE, clean, GOLD, image, NAVY, wrap } from '@/lib/letterpdf'
import { ACCEPTANCE, COVER_LABEL, DEFAULT_TITLE, discountLabel, lineDiscount, lineTotal, money, totals, type Quote, type QuoteModel } from '@/lib/quotes'

const dateFr = (d: string) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`))
const TXT = rgb(0.15, 0.16, 0.18), GREY = rgb(0.4, 0.43, 0.5), LINE = rgb(0.8, 0.84, 0.9), WHITE = rgb(1, 1, 1)

/** Offre technique et financière (projet, service, formation) en PDF : page de garde, contexte, sections, offre financière, conditions, signatures. */
export async function offerPdf(q: Quote, stampUrl: string | null, signerName = 'Petronil DAGA'): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const italic = await doc.embedFont(StandardFonts.HelveticaOblique)
  const logo = await doc.embedPng(await readFile(path.join(process.cwd(), 'public/images/logo.png')))
  const stamp = await image(doc, stampUrl)
  const W = 595.28, H = 841.89, M = 52, CW = W - 2 * M, BOTTOM = 84
  const model = (q.model ?? 'projet') as QuoteModel
  const t = totals(q.items, q.tva_rate)

  const footer = (pg: PDFPage) => {
    const lines = ['N° CC : 1803163U  |  N° RCCM : CI-ABJ-2018-A-01659  |  IB : BOA CI 032 01011 005609240019 84', '(00225) 27 22 54 00 53 / 07 48 96 02 31  -  infos@aitech-ci.com', 'Cocody Cité des Arts, en face de Fin’elle  -  www.aitech-ci.com']
    pg.drawRectangle({ x: 0, y: 0, width: W, height: 54, color: NAVY })
    pg.drawRectangle({ x: 0, y: 54, width: W, height: 2.5, color: GOLD })
    lines.forEach((l, i) => { const c = clean(l); pg.drawText(c, { x: (W - font.widthOfTextAtSize(c, 7.4)) / 2, y: 38 - i * 11, size: 7.4, font, color: WHITE }) })
  }
  const center = (pg: PDFPage, txt: string, f: PDFFont, sz: number, yy: number, col = TXT) => { const c = clean(txt); pg.drawText(c, { x: (W - f.widthOfTextAtSize(c, sz)) / 2, y: yy, size: sz, font: f, color: col }) }

  // Page de garde.
  let page = doc.addPage([W, H])
  footer(page)
  const lw = 190, lhg = (logo.height / logo.width) * lw
  page.drawImage(logo, { x: (W - lw) / 2, y: H - 70 - lhg, width: lw, height: lhg })
  let y = H - 70 - lhg - 50
  const aw = bold.widthOfTextAtSize('AITECH', 30), cw = bold.widthOfTextAtSize(' CÔTE D’IVOIRE', 22), sx = (W - aw - cw) / 2
  page.drawText('AITECH', { x: sx, y, size: 30, font: bold, color: BLUE })
  page.drawText(clean(' CÔTE D’IVOIRE'), { x: sx + aw, y, size: 22, font: bold, color: NAVY })
  y -= 44
  for (const l of wrap((q.doc_title?.trim() || DEFAULT_TITLE[model]).toUpperCase(), bold, 24, CW)) { center(page, l.t, bold, 24, y, NAVY); y -= 30 }
  y -= 16
  center(page, COVER_LABEL[model], bold, 11, y, GOLD); y -= 22
  for (const l of wrap(q.subject || '—', font, 16, CW - 40)) { center(page, l.t, font, 16, y); y -= 21 }
  y -= 14
  for (const l of wrap(q.client_name, bold, 20, CW - 40)) { center(page, l.t, bold, 20, y, BLUE); y -= 26 }
  y -= 26
  const meta: [string, string][] = [['Prestataire', 'AITECH Côte d’Ivoire'], ['Client', q.client_name], ['Référence', q.number], ['Contact', 'infos@aitech-ci.com'], ['Lieu', 'Abidjan, Côte d’Ivoire'], ['Date d’émission', dateFr(q.issued_on)]]
  const lblW = 130, valW = 250, mx = (W - lblW - valW) / 2
  for (const [k, v] of meta) {
    page.drawRectangle({ x: mx, y: y - 7, width: lblW, height: 24, color: rgb(0.918, 0.949, 0.98) })
    const kk = clean(k); page.drawText(kk, { x: mx + lblW - 12 - bold.widthOfTextAtSize(kk, 10.5), y, size: 10.5, font: bold, color: NAVY })
    page.drawText(wrap(v, font, 10.5, valW - 20)[0]?.t ?? '', { x: mx + lblW + 14, y, size: 10.5, font, color: TXT })
    y -= 24
  }
  center(page, '« L’avenir digital de votre entreprise »', italic, 11.5, Math.min(y - 34, 150), GOLD)

  // Pages de contenu.
  const newPage = () => {
    page = doc.addPage([W, H]); footer(page)
    page.drawText(clean(`AITECH CÔTE D’IVOIRE  -  ${q.number}`), { x: M, y: H - 34, size: 7.5, font: bold, color: BLUE })
    page.drawLine({ start: { x: M, y: H - 40 }, end: { x: W - M, y: H - 40 }, thickness: 0.6, color: BLUE })
    y = H - 72
  }
  newPage()
  const need = (h: number) => { if (y - h < BOTTOM) newPage() }
  const h4 = (txt: string) => { need(60); y -= 10; page.drawText(clean(txt), { x: M, y, size: 15, font: bold, color: NAVY }); y -= 8; page.drawLine({ start: { x: M, y }, end: { x: M + 40, y }, thickness: 1.6, color: GOLD }); y -= 16 }
  const para = (txt: string, f: PDFFont, sz: number, x: number, w: number, col = TXT, lh = sz + 4.5) => { for (const l of wrap(txt, f, sz, w)) { need(lh); page.drawText(l.t, { x, y, size: sz, font: f, color: col }); y -= lh } }
  /** Texte avec puces (« - ») et sous-titres (ligne courte commençant par une majuscule, sans point). */
  const rich = (text: string) => {
    for (const raw of text.split(/\r?\n/)) {
      const l = raw.trim()
      if (!l) { y -= 4; continue }
      if (l.startsWith('- ')) { const lines = wrap(l.slice(2), font, 10.5, CW - 22); need(15); page.drawCircle({ x: M + 8, y: y + 3.5, size: 1.6, color: BLUE }); for (const ln of lines) { need(15); page.drawText(ln.t, { x: M + 18, y, size: 10.5, font, color: TXT }); y -= 15 } }
      else if (/^[A-ZÉ][^.:;]{1,60}$/.test(l)) { y -= 4; para(l, bold, 10.5, M, CW, BLUE, 15) }
      else para(l, font, 10.5, M, CW, TXT, 15)
    }
  }
  if (q.intro) { h4('Contexte et besoin'); rich(q.intro) }
  for (const s of q.sections.filter((x) => x.title || x.body)) { h4(s.title); rich(s.body) }

  // Offre financière.
  h4('Offre financière')
  const cQ = 34, cM = 84, cP = 66, cPr = 96, cD = CW - cQ - cM - cP - cPr
  const xs = { pr: M, d: M + cPr, q: M + cPr + cD, m: M + cPr + cD + cQ, p: M + cPr + cD + cQ + cM }
  const size = 9, pad = 5, lh = 11.5
  const cell = (txt: string, x: number, w: number, yy: number, f: PDFFont = font, align: 'l' | 'r' | 'c' = 'l', col = TXT) => { const c = clean(txt), tw = f.widthOfTextAtSize(c, size); page.drawText(c, { x: align === 'r' ? x + w - pad - tw : align === 'c' ? x + (w - tw) / 2 : x + pad, y: yy, size, font: f, color: col }) }
  const header = () => { page.drawRectangle({ x: M, y: y - 20, width: CW, height: 20, color: NAVY }); const yy = y - 14; cell('Prestation', xs.pr, cPr, yy, bold, 'l', WHITE); cell('Description', xs.d, cD, yy, bold, 'l', WHITE); cell('Qté', xs.q, cQ, yy, bold, 'c', WHITE); cell('Montant FCFA', xs.m, cM, yy, bold, 'r', WHITE); cell('Périodicité', xs.p, cP, yy, bold, 'l', WHITE); y -= 20 }
  need(60); header()
  for (const [k, i] of q.items.entries()) {
    const pl = wrap(i.designation, bold, size, cPr - 2 * pad), dl = wrap(i.spec ?? '', font, size, cD - 2 * pad)
    const amt = i.offered ? 'Offerte' : i.unit_price == null ? 'Sur devis' : money(lineTotal(i))
    const note = lineDiscount(i) > 0 ? `remise ${discountLabel(i)} incluse` : ''
    const rows = Math.max(pl.length, dl.length, note ? 2 : 1), h = rows * lh + 2 * pad - 2
    if (y - h < BOTTOM) { newPage(); header() }
    if (k % 2 === 1) page.drawRectangle({ x: M, y: y - h, width: CW, height: h, color: rgb(0.945, 0.965, 0.985) })
    const top = y - pad - 7
    pl.forEach((l, r) => page.drawText(l.t, { x: xs.pr + pad, y: top - r * lh, size, font: bold, color: TXT }))
    dl.forEach((l, r) => page.drawText(l.t, { x: xs.d + pad, y: top - r * lh, size: 8.5, font, color: rgb(0.3, 0.33, 0.38) }))
    cell(String(Number(i.qty)), xs.q, cQ, top, font, 'c'); cell(amt, xs.m, cM, top, bold, 'r', i.offered ? BLUE : TXT)
    if (note) { const nn = clean(note); page.drawText(nn, { x: xs.m + cM - pad - font.widthOfTextAtSize(nn, 7), y: top - lh, size: 7, font, color: BLUE }) }
    cell(i.period || '-', xs.p, cP, top)
    page.drawLine({ start: { x: M, y: y - h }, end: { x: W - M, y: y - h }, thickness: 0.4, color: LINE })
    y -= h
  }
  y -= 14; need(40)
  const label = `Montant total${q.tva_rate > 0 ? ' HT' : ''} : `, val = `${money(t.ht)} FCFA`
  page.drawText(clean(label), { x: M, y, size: 11, font: bold, color: TXT })
  page.drawText(clean(val), { x: M + bold.widthOfTextAtSize(clean(label), 11), y, size: 11, font: bold, color: BLUE })
  y -= 17
  if (q.tva_rate > 0) {
    const l2 = `TVA ${String(q.tva_rate).replace('.', ',')} % : ${money(t.vat)} FCFA   |   `, l3 = 'TTC : ', v3 = `${money(t.ttc)} FCFA`
    page.drawText(clean(l2), { x: M, y, size: 10.5, font, color: TXT })
    const x3 = M + font.widthOfTextAtSize(clean(l2), 10.5)
    page.drawText(l3, { x: x3, y, size: 10.5, font: bold, color: TXT }); page.drawText(clean(v3), { x: x3 + bold.widthOfTextAtSize(l3, 10.5), y, size: 10.5, font: bold, color: BLUE }); y -= 17
  }

  h4('Conditions')
  const conds = [`Durée de validité de l’offre : ${q.validity_days} jours à compter du ${dateFr(q.issued_on)}.`, ...(q.delivery ? [`Délai de réalisation : ${q.delivery}`] : []), `Mode de règlement : ${q.payment_terms}.`, ...(q.notes ? [q.notes] : [])]
  for (const c of conds) rich(`- ${c}`)
  h4('Acceptation de l’offre'); para(ACCEPTANCE, font, 10.5, M, CW, TXT, 15)

  // Signatures : AITECH à gauche, client à droite.
  need(290); h4('Signatures')
  const sy = y, colW = (CW - 30) / 2, rx = M + colW + 30
  page.drawText('POUR AITECH CÔTE D’IVOIRE', { x: M, y: sy, size: 10, font: bold, color: NAVY })
  page.drawText(clean(`Nom : ${signerName}`), { x: M, y: sy - 18, size: 10, font, color: TXT })
  page.drawText('Fonction : ______________________', { x: M, y: sy - 36, size: 10, font, color: TXT })
  page.drawText('Date : ________________________', { x: M, y: sy - 54, size: 10, font, color: TXT })
  let ay = sy - 66
  if (stamp) { const k = Math.min(200 / stamp.width, 125 / stamp.height), w = stamp.width * k, h = stamp.height * k; page.drawImage(stamp, { x: M, y: ay - h, width: w, height: h, opacity: 0.92 }); ay -= h + 4 }
  page.drawText('Signature et cachet, précédé de la mention « lu et approuvé »', { x: M, y: ay - 6, size: 7.5, font: italic, color: GREY })
  page.drawText(clean(`POUR ${q.client_name.toUpperCase()}`), { x: rx, y: sy, size: 10, font: bold, color: NAVY })
  page.drawText('Nom : ______________________', { x: rx, y: sy - 18, size: 10, font, color: TXT })
  page.drawText('Fonction : ______________________', { x: rx, y: sy - 36, size: 10, font, color: TXT })
  page.drawText(clean(`Date : ${q.accepted_at ? new Date(q.accepted_at).toLocaleDateString('fr-FR') : '________________________'}`), { x: rx, y: sy - 54, size: 10, font, color: TXT })
  if (q.accepted_by) page.drawText(clean(`Bon pour accord · ${q.accepted_by}`), { x: rx, y: sy - 72, size: 9, font: bold, color: BLUE })
  else page.drawText('Signature et cachet', { x: rx, y: sy - 72, size: 7.5, font: italic, color: GREY })

  const pages = doc.getPages()
  pages.forEach((pg, i) => { if (i === 0) return; const tx = `Page ${i + 1} / ${pages.length}`; pg.drawText(tx, { x: W - M - font.widthOfTextAtSize(tx, 7.5), y: 62, size: 7.5, font, color: rgb(0.45, 0.5, 0.58) }) })
  return doc.save()
}
