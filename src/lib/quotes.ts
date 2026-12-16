export type QuoteKind = 'devis' | 'proforma'
export type QuoteModel = 'materiel' | 'projet' | 'service' | 'formation' | 'proforma'
export type QuoteStatus = 'brouillon' | 'envoye' | 'accepte' | 'refuse' | 'expire'
export type QItem = { id?: string; position?: number; qty: number; designation: string; spec: string | null; unit_price: number | null; offered: boolean; period: string | null; sheet?: string | null; discount_type?: 'pct' | 'amount' | null; discount_value?: number | null }
export type Section = { title: string; body: string }
export type Quote = {
  id: string; kind: QuoteKind; model: QuoteModel; doc_title?: string | null; number: string; status: QuoteStatus; request_id?: string | null; parent_id?: string | null; token?: string
  client_type: 'entreprise' | 'particulier'; client_name: string; contact_name: string | null; email: string | null; phone: string | null
  subject: string | null; intro: string | null; sections: Section[]; validity_days: number; delivery: string | null; payment_terms: string
  notes: string | null; tva_rate: number; issued_on: string; sent_at: string | null; sent_via: string | null; viewed_at: string | null
  accepted_at: string | null; accepted_by: string | null; created_at: string; updated_at?: string; items: QItem[]
}

export const MODEL_LABEL: Record<QuoteModel, string> = { materiel: 'Achat de matériel', projet: 'Projet dev / installation', service: 'Service / abonnement', formation: 'Formation', proforma: 'Proforma' }
export const MODEL_HINT: Record<QuoteModel, string> = {
  materiel: 'Fiche technique de chaque matériel + offre financière. Pas d’offre technique.',
  projet: 'Offre technique (contexte, périmètre, responsabilités) + offre financière.',
  service: 'Périmètre du service, périodicité, engagement + offre financière.',
  formation: 'Objectifs, programme, public, durée et modalités + offre financière.',
  proforma: 'Tableau proforma simple.',
}
/** Titre affiché sur la page de garde, selon le modèle (modifiable dans l'éditeur). */
export const DEFAULT_TITLE: Record<QuoteModel, string> = { materiel: 'DEVIS', projet: 'OFFRE TECHNIQUE ET FINANCIÈRE', service: 'OFFRE DE SERVICE', formation: 'OFFRE DE FORMATION', proforma: 'FACTURE PROFORMA' }
export const COVER_LABEL: Record<QuoteModel, string> = { materiel: 'Objet', projet: 'Projet', service: 'Service', formation: 'Formation', proforma: 'Objet' }
export const kindOf = (m: QuoteModel): QuoteKind => (m === 'proforma' ? 'proforma' : 'devis')
/** Modèle conseillé d'après les prestations demandées. */
export function guessModel(text: string): QuoteModel {
  const t = text.toLowerCase()
  if (/formation|formateur|atelier|s[ée]minaire|certification|cours/.test(t)) return 'formation'
  if (/abonnement|infog[ée]rance|maintenance|h[ée]bergement|sauvegarde|support|contrat/.test(t)) return 'service'
  if (/achat|fourniture|mat[ée]riel|ordinateur|laptop|imprimante|cam[ée]ra|switch|routeur|serveur|onduleur|[ée]cran|licence/.test(t)) return 'materiel'
  return 'projet'
}
export const KIND_LABEL: Record<QuoteKind, string> = { devis: 'Devis', proforma: 'Proforma' }
export const STATUS_LABEL: Record<QuoteStatus, string> = { brouillon: 'Brouillon', envoye: 'Envoyé', accepte: 'Accepté', refuse: 'Refusé', expire: 'Expiré' }
export const PERIODS = ['Unique', 'Mensuel', 'Trimestriel', 'Annuel']

type Priced = Pick<QItem, 'qty' | 'unit_price' | 'offered'> & { discount_type?: 'pct' | 'amount' | null; discount_value?: number | null }
/** Montant de la ligne avant remise. */
export const lineGross = (i: Priced) => (i.offered ? 0 : Math.round((Number(i.qty) || 0) * (Number(i.unit_price) || 0)))
/** Remise de la ligne : en pourcentage (plafonné à 100 %) ou en montant (plafonné au montant de la ligne). */
export function lineDiscount(i: Priced) {
  const g = lineGross(i), v = Number(i.discount_value) || 0
  if (!g || !v || !i.discount_type) return 0
  return Math.min(g, Math.round(i.discount_type === 'pct' ? (g * Math.min(100, v)) / 100 : v))
}
export const lineTotal = (i: Priced) => lineGross(i) - lineDiscount(i)
/** Libellé de la remise d'une ligne : « 10 % » ou « 5 000 ». */
export const discountLabel = (i: Priced) => (!lineDiscount(i) ? '' : i.discount_type === 'pct' ? `${String(Math.min(100, Number(i.discount_value))).replace('.', ',')} %` : money(lineDiscount(i)))
export function totals(items: QItem[], tva: number) {
  const gross = items.reduce((s, i) => s + lineGross(i), 0)
  const discount = items.reduce((s, i) => s + lineDiscount(i), 0)
  const ht = gross - discount
  const vat = Math.round((ht * (tva || 0)) / 100)
  return { gross, discount, ht, vat, ttc: ht + vat }
}
export const money = (n: number) => new Intl.NumberFormat('fr-FR').format(Math.round(n)).replace(/[  ]/g, ' ')

const U = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize']
const T = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante']
function under100(n: number, last = true): string {
  if (n < 17) return U[n]
  if (n < 20) return `dix-${U[n - 10]}`
  if (n < 70) { const d = Math.floor(n / 10), u = n % 10; return u === 0 ? T[d] : u === 1 ? `${T[d]} et un` : `${T[d]}-${U[u]}` }
  if (n < 80) { const r = n - 60; return n === 71 ? 'soixante et onze' : `soixante-${under100(r)}` }
  if (n === 80) return last ? 'quatre-vingts' : 'quatre-vingt'
  return `quatre-vingt-${under100(n - 80)}`
}
function under1000(n: number, last: boolean): string {
  const c = Math.floor(n / 100), r = n % 100
  let out = ''
  if (c > 0) out = c === 1 ? 'cent' : `${U[c]} cent${r === 0 && last ? 's' : ''}`
  if (r > 0) out += (out ? ' ' : '') + under100(r, last)
  return out
}
/** Montant en lettres, en français (ex. 60 000 → « Soixante mille »). */
export function words(n: number): string {
  n = Math.floor(Math.abs(n))
  if (n === 0) return 'Zéro'
  const parts: string[] = []
  const bil = Math.floor(n / 1e9), mil = Math.floor((n % 1e9) / 1e6), mille = Math.floor((n % 1e6) / 1000), rest = n % 1000
  if (bil) parts.push(`${under1000(bil, false)} milliard${bil > 1 ? 's' : ''}`)
  if (mil) parts.push(`${under1000(mil, false)} million${mil > 1 ? 's' : ''}`)
  if (mille) parts.push(mille === 1 ? 'mille' : `${under1000(mille, false)} mille`)
  if (rest) parts.push(under1000(rest, true))
  const s = parts.join(' ')
  return s.charAt(0).toUpperCase() + s.slice(1)
}
export const inWords = (n: number) => `${words(n)} (${money(n)}) Francs CFA`

export const DEFAULT_SECTIONS: Section[] = [
  { title: 'Responsabilités des parties', body: 'AITECH Côte d’Ivoire\n- Réaliser les prestations prévues au périmètre validé.\n- Informer le client des éventuels blocages techniques ou dépendances.\n- Effectuer les tests de fonctionnement associés aux livrables.\n- Livrer selon le calendrier convenu.\n\nLe client\n- Fournir les contenus, accès et informations nécessaires.\n- Valider les livrables dans les délais convenus.\n- Assurer la disponibilité des interlocuteurs.' },
]
export const SERVICE_SECTIONS: Section[] = [
  { title: 'Périmètre du service', body: '- Prestations incluses :\n- Prestations non incluses :\n- Équipements ou sites concernés :' },
  { title: 'Niveau de service et engagement', body: '- Horaires de prise en charge :\n- Délai de première réponse :\n- Durée d’engagement et conditions de résiliation :' },
  DEFAULT_SECTIONS[0],
]
export const FORMATION_SECTIONS: Section[] = [
  { title: 'Objectifs pédagogiques', body: '- Objectif 1 :\n- Objectif 2 :' },
  { title: 'Programme', body: '- Module 1 :\n- Module 2 :\n- Module 3 :' },
  { title: 'Public et prérequis', body: '- Public concerné :\n- Prérequis :' },
  { title: 'Modalités', body: '- Durée et calendrier :\n- Lieu ou format (présentiel / en ligne) :\n- Effectif :\n- Supports remis et attestation :' },
]
export const sectionsFor = (m: QuoteModel): Section[] => (m === 'projet' ? DEFAULT_SECTIONS : m === 'service' ? SERVICE_SECTIONS : m === 'formation' ? FORMATION_SECTIONS : [])
export const ACCEPTANCE = 'La signature de la présente offre vaut accord sur son périmètre, son montant, ses modalités de paiement et ses réserves. Elle pourra servir de base à l’établissement du contrat ou du bon de commande entre les parties.'
