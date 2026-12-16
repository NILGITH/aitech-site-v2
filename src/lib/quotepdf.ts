import 'server-only'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import { BLUE, clean, GOLD, image, NAVY, wrap } from '@/lib/letterpdf'
import { offerPdf } from '@/lib/offerpdf'
import { discountLabel, inWords, lineTotal, money, totals, type Quote } from '@/lib/quotes'

const dateFr = (d: string) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`))
const TXT = rgb(0.15, 0.16, 0.18), LINEC = rgb(0.8, 0.84, 0.9)

/** Facture proforma (ou devis de matériel) en PDF, aux couleurs d'AITECH : tableau, remises par ligne, totaux, conditions, signatures. */
export async function quotePdf(q: Quote, stampUrl: string | null, signerName = 'Petronil DAGA'): Promise<Uint8Array> {
  // Offres techniques et financières (projet, service, formation) : mise en page propre, comme l'aperçu.
  const model = q.model ?? (q.kind === 'proforma' ? 'proforma' : 'projet')
  if (model === 'projet' || model === 'service' || model === 'formation') return offerPdf(q, stampUrl, signerName)
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const italic = await doc.embedFont(StandardFonts.HelveticaOblique)
  const logo = await doc.embedPng(await readFile(path.join(process.cwd(), 'public/images/logo.png')))
  const stamp = await image(doc, stampUrl)
  const W = 595.28, H = 841.89, M = 48, CW = W - 2 * M
  const t = totals(q.items, q.tva_rate)
  const hasDisc = t.discount > 0
  const hasSpec = q.items.some((i) => (i.spec ?? '').trim())
  const mat = model === 'materiel'

  const footer = (pg: PDFPage) => {
    const lines = ['N° CC : 1803163U  |  N° RCCM : CI-ABJ-2018-A-01659  |  IB : BOA CI 032 01011 005609240019 84', '(00225) 27 22 54 00 53 / 07 48 96 02 31  -  infos@aitech-ci.com', 'Cocody Cité des Arts, en face de Fin’elle  -  www.aitech-ci.com']
    pg.drawRectangle({ x: 0, y: 0, width: W, height: 54, color: NAVY })
    pg.drawRectangle({ x: 0, y: 54, width: W, height: 2.5, color: GOLD })
    lines.forEach((l, i) => { const c = clean(l); pg.drawText(c, { x: (W - font.widthOfTextAtSize(c, 7.4)) / 2, y: 38 - i * 11, size: 7.4, font, color: rgb(1, 1, 1) }) })
  }
  const BOTTOM = 80
  let page = doc.addPage([W, H])
  footer(page)
  const lw = 100, lhg = (logo.height / logo.width) * lw
  page.drawImage(logo, { x: M, y: H - 38 - lhg, width: lw, height: lhg })
  const title = clean(mat ? 'DEVIS' : 'FACTURE PROFORMA')
  page.drawText(title, { x: W - M - bold.widthOfTextAtSize(title, 17), y: H - 38 - lhg + 14, size: 17, font: bold, color: NAVY })
  const ref = clean(`N° ${q.number}`)
  page.drawText(ref, { x: W - M - bold.widthOfTextAtSize(ref, 10), y: H - 38 - lhg, size: 10, font: bold, color: BLUE })
  page.drawLine({ start: { x: M, y: H - 48 - lhg }, end: { x: W - M, y: H - 48 - lhg }, thickness: 1.2, color: BLUE })
  let y = H - 48 - lhg - 22

  // Bloc d'informations : client à gauche, dates et conditions à droite.
  const info = (label: string, value: string, x: number, yy: number, w: number) => {
    page.drawText(clean(label), { x, y: yy, size: 8, font: bold, color: BLUE })
    let k = 0
    for (const ln of wrap(value || '—', font, 10, w)) { page.drawText(ln.t, { x, y: yy - 12 - k * 12.5, size: 10, font, color: TXT }); k++ }
    return 12 + k * 12.5
  }
  const client = `${q.client_name}${q.contact_name && q.client_type === 'entreprise' ? `\nà l’attention de ${q.contact_name}` : ''}`
  const h1 = info('CLIENT', client, M, y, CW * 0.52)
  const h2 = info('DATE D’ÉMISSION', `Abidjan, le ${dateFr(q.issued_on)}`, M + CW * 0.6, y, CW * 0.4)
  y -= Math.max(h1, h2) + 12
  const h3 = info(mat ? 'OBJET' : 'NATURE DES TRAVAUX', q.subject ?? '', M, y, CW)
  y -= h3 + 14

  // Tableau : colonnes selon la présence de spécifications et de remises.
  const size = 9, lh = 11.5, pad = 5
  const cQty = 34, cPu = 64, cDisc = hasDisc ? 62 : 0, cTot = 72
  const rest = CW - cQty - cPu - cDisc - cTot
  const cDes = hasSpec ? rest * 0.4 : rest, cSpec = hasSpec ? rest * 0.6 : 0
  const xs = { qty: M, des: M + cQty, spec: M + cQty + cDes, pu: M + cQty + cDes + cSpec, disc: M + cQty + cDes + cSpec + cPu, tot: M + cQty + cDes + cSpec + cPu + cDisc }
  const cell = (txt: string, x: number, w: number, yy: number, f: PDFFont = font, align: 'l' | 'r' | 'c' = 'l', col = TXT) => {
    const c = clean(txt)
    const tw = f.widthOfTextAtSize(c, size)
    page.drawText(c, { x: align === 'r' ? x + w - pad - tw : align === 'c' ? x + (w - tw) / 2 : x + pad, y: yy, size, font: f, color: col })
  }
  const header = () => {
    page.drawRectangle({ x: M, y: y - 20, width: CW, height: 20, color: NAVY })
    const w = rgb(1, 1, 1), yy = y - 14
    cell('QTÉ', xs.qty, cQty, yy, bold, 'c', w); cell('Désignation', xs.des, cDes, yy, bold, 'l', w)
    if (hasSpec) cell('Spécification', xs.spec, cSpec, yy, bold, 'l', w)
    cell('Prix U.', xs.pu, cPu, yy, bold, 'r', w)
    if (hasDisc) cell('Remise', xs.disc, cDisc, yy, bold, 'r', w)
    cell('Total FCFA', xs.tot, cTot, yy, bold, 'r', w)
    y -= 20
  }
  const newPage = () => { page = doc.addPage([W, H]); footer(page); page.drawText(clean(`AITECH CÔTE D’IVOIRE  -  ${q.number}`), { x: M, y: H - 34, size: 7.5, font: bold, color: BLUE }); page.drawLine({ start: { x: M, y: H - 40 }, end: { x: W - M, y: H - 40 }, thickness: 0.6, color: BLUE }); y = H - 62 }
  if (mat && q.items.some((i) => i.sheet)) {
    const h4 = (txt: string) => { if (y - 40 < BOTTOM) newPage(); page.drawText(clean(txt), { x: M, y, size: 13, font: bold, color: NAVY }); y -= 8; page.drawLine({ start: { x: M, y }, end: { x: M + 36, y }, thickness: 1.6, color: GOLD }); y -= 14 }
    h4('Fiches techniques')
    for (const i of q.items.filter((x) => x.sheet)) {
      if (y - 50 < BOTTOM) newPage()
      page.drawText(clean(`${i.designation}${Number(i.qty) > 1 ? ` (x${Number(i.qty)})` : ''}`), { x: M, y, size: 10.5, font: bold, color: BLUE }); y -= 8
      const kw = 150
      for (const raw of i.sheet!.split('\n').map((l) => l.trim()).filter(Boolean)) {
        const m = /^[-•]?\s*([^:]{1,60}?)\s*:\s*(.+)$/.exec(raw)
        const kl = m ? wrap(m[1], bold, 9, kw - 12) : [], vl = wrap(m ? m[2] : raw.replace(/^[-•]\s*/, ''), font, 9, m ? CW - kw - 12 : CW - 12)
        const rh = Math.max(kl.length, vl.length) * 11.5 + 6
        if (y - rh < BOTTOM) newPage()
        if (m) page.drawRectangle({ x: M, y: y - rh, width: kw, height: rh, color: rgb(0.918, 0.949, 0.98) })
        page.drawRectangle({ x: M, y: y - rh, width: CW, height: rh, borderColor: LINEC, borderWidth: 0.4 })
        kl.forEach((l, r) => page.drawText(l.t, { x: M + 6, y: y - 12 - r * 11.5, size: 9, font: bold, color: NAVY }))
        vl.forEach((l, r) => page.drawText(l.t, { x: (m ? M + kw : M) + 6, y: y - 12 - r * 11.5, size: 9, font, color: TXT }))
        y -= rh
      }
      y -= 12
    }
    y -= 8
    h4('Offre financière')
  }
  header()
  for (const [k, i] of q.items.entries()) {
    const dl = wrap(i.designation, font, size, cDes - 2 * pad), sl = hasSpec ? wrap(i.spec ?? '', font, size, cSpec - 2 * pad) : []
    const rows = Math.max(dl.length, sl.length, 1)
    const h = rows * lh + 2 * pad - 2
    if (y - h < BOTTOM) { newPage(); header() }
    if (k % 2 === 1) page.drawRectangle({ x: M, y: y - h, width: CW, height: h, color: rgb(0.945, 0.965, 0.985) })
    const top = y - pad - 7
    cell(String(Number(i.qty)).padStart(2, '0'), xs.qty, cQty, top, font, 'c')
    dl.forEach((l, r) => page.drawText(l.t, { x: xs.des + pad, y: top - r * lh, size, font: bold, color: TXT }))
    sl.forEach((l, r) => page.drawText(l.t, { x: xs.spec + pad, y: top - r * lh, size: 8.5, font, color: rgb(0.3, 0.33, 0.38) }))
    if (i.offered) cell('Offerte', xs.pu, cPu + cDisc + cTot, top, bold, 'r', BLUE)
    else {
      cell(i.unit_price == null ? '' : money(i.unit_price), xs.pu, cPu, top, font, 'r')
      if (hasDisc) cell(discountLabel(i) ? `- ${discountLabel(i)}` : '', xs.disc, cDisc, top, font, 'r', BLUE)
      cell(money(lineTotal(i)), xs.tot, cTot, top, bold, 'r')
    }
    page.drawLine({ start: { x: M, y: y - h }, end: { x: W - M, y: y - h }, thickness: 0.4, color: rgb(0.8, 0.84, 0.9) })
    y -= h
  }

  // Totaux alignés à droite.
  const sumRows: [string, string][] = []
  if (hasDisc) sumRows.push(['Total avant remises', money(t.gross)], ['Remises accordées', `- ${money(t.discount)}`])
  if (q.tva_rate > 0) sumRows.push(['Total HT', money(t.ht)], [`TVA ${String(q.tva_rate).replace('.', ',')} %`, money(t.vat)])
  if (y - (sumRows.length * 15 + 40) < BOTTOM) newPage()
  y -= 6
  const bx = M + CW - 250
  for (const [l, v] of sumRows) {
    page.drawText(clean(l), { x: bx + 8, y: y - 11, size: 9.5, font, color: TXT })
    const vv = clean(v); page.drawText(vv, { x: W - M - pad - bold.widthOfTextAtSize(vv, 9.5), y: y - 11, size: 9.5, font: bold, color: TXT })
    page.drawLine({ start: { x: bx, y: y - 15 }, end: { x: W - M, y: y - 15 }, thickness: 0.4, color: rgb(0.8, 0.84, 0.9) })
    y -= 15
  }
  page.drawRectangle({ x: bx, y: y - 24, width: 250, height: 24, color: NAVY })
  page.drawText(clean(`TOTAL${q.tva_rate > 0 ? ' TTC' : ''}`), { x: bx + 8, y: y - 16, size: 10.5, font: bold, color: rgb(1, 1, 1) })
  const tt = clean(`${money(t.ttc)} FCFA`); page.drawText(tt, { x: W - M - pad - bold.widthOfTextAtSize(tt, 10.5), y: y - 16, size: 10.5, font: bold, color: rgb(1, 1, 1) })
  y -= 24 + 16

  const block = (lines: string[], f: PDFFont, sz: number, x: number, w: number, col = TXT) => { for (const l of lines) for (const ln of wrap(l, f, sz, w)) { if (y < BOTTOM) newPage(); page.drawText(ln.t, { x, y, size: sz, font: f, color: col }); y -= sz + 3.5 } }
  block([`Arrêtée ${mat ? 'le présent devis' : 'la présente facture proforma'} à la somme de : ${inWords(t.ttc)}`], italic, 9.5, M, CW)
  y -= 8
  const nb = [`Durée de validité de l’offre : ${q.validity_days} jour${q.validity_days > 1 ? 's' : ''}`, ...(q.delivery ? [`Délai de livraison : ${q.delivery}`] : []), `Mode de règlement : ${q.payment_terms}`, ...(q.notes ? [q.notes] : [])]
  if (y - nb.length * 15 - 150 < BOTTOM) newPage()
  page.drawText('NB', { x: M, y, size: 9.5, font: bold, color: NAVY }); y -= 14
  for (const l of nb) block([`-  ${l}`], font, 9.5, M + 6, CW - 6)

  // Signatures : client à gauche, AITECH (cachet) à droite.
  y -= 14
  if (y - 190 < BOTTOM) newPage()
  const sy = y
  page.drawText(clean(q.client_name), { x: M, y: sy, size: 10, font: bold, color: NAVY })
  y = sy - 14
  block(['Signature et cachet avec la mention « bon pour accord »'], italic, 8, M, 245, rgb(0.4, 0.43, 0.5))
  if (q.accepted_by) { y -= 4; block([`Bon pour accord · ${q.accepted_by}${q.accepted_at ? ` · ${new Date(q.accepted_at).toLocaleDateString('fr-FR')}` : ''}`], bold, 8.5, M, 220, BLUE) }
  const rx = W - M - 215
  page.drawText('AITECH CI', { x: rx, y: sy, size: 10, font: bold, color: NAVY })
  if (stamp) { const k = Math.min(200 / stamp.width, 125 / stamp.height), w = stamp.width * k, h = stamp.height * k; page.drawImage(stamp, { x: rx, y: sy - 8 - h, width: w, height: h, opacity: 0.92 }); page.drawText(clean(signerName), { x: rx, y: sy - 18 - h, size: 9, font: bold, color: TXT }) }
  else page.drawText(clean(signerName), { x: rx, y: sy - 60, size: 9, font: bold, color: TXT })

  const pages = doc.getPages()
  if (pages.length > 1) pages.forEach((pg, i) => { const tx = `Page ${i + 1} / ${pages.length}`; pg.drawText(tx, { x: W - M - font.widthOfTextAtSize(tx, 7.5), y: 62, size: 7.5, font, color: rgb(0.45, 0.5, 0.58) }) })
  return doc.save()
}
