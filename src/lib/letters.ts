export type LetterStatus = 'brouillon' | 'a_valider' | 'valide' | 'refuse' | 'envoye'
export type Letter = {
  id: string; number: string; kind: 'courrier' | 'relance' | 'client'; client_name: string; recipient_name: string | null; email: string | null
  subject: string; body: string; tag?: string | null; cc_emails: string[]; files?: unknown; status: LetterStatus; ref_type: string | null; ref_id: string | null
  created_by: string | null; requested_at: string | null; validated_by: string | null; validated_at: string | null; dg_note: string | null
  sent_at: string | null; sent_ok: boolean | null; created_at: string
}
export const LETTER_STATUS: Record<LetterStatus, string> = { brouillon: 'Brouillon', a_valider: 'À valider par le DG', valide: 'Validé (envoi à refaire)', refuse: 'Refusé', envoye: 'Envoyé' }
export const LETTER_KIND: Record<Letter['kind'], string> = { courrier: 'Courrier', relance: 'Relance de paiement', client: 'Courrier client' }
export const frDate = (iso?: string | null) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Abidjan' }).format(iso ? new Date(iso) : new Date())
/** Modifiable tant que le DG n'a pas validé ; en validation, l'auteur ou le DG peut encore corriger le texte. */
export const editable = (s: LetterStatus) => s === 'brouillon' || s === 'refuse' || s === 'a_valider'

/** Référence officielle : AI-(3 premières consonnes de l'entreprise)-(mois)(jour)-(année), ex. AI-HRT-1216-2026. */
export function letterRef(company: string, iso?: string | null) {
  const letters = company.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z]/g, '')
  const cons = letters.replace(/[AEIOUY]/g, '')
  const code = (cons + letters + 'XXX').slice(0, 3)
  const p = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Africa/Abidjan' }).formatToParts(iso ? new Date(iso) : new Date())
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? ''
  return `AI-${code}-${g('month')}${g('day')}-${g('year')}`
}

/** Libellé de l'en-tête, choisi selon l'objet du courrier. */
export function letterTag(subject: string, body = '', kind: Letter['kind'] = 'courrier') {
  const t = `${subject} ${body.slice(0, 400)}`.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const rules: [RegExp, string][] = [
    [/avant (l.)?echeance|echeance (a venir|proche|prochaine)|rappel d.echeance/, 'RAPPEL D’ÉCHÉANCE'],
    [/relance|impaye|retard de paiement|mise en demeure|recouvrement/, 'RELANCE DE PAIEMENT'],
    [/facture|reglement|paiement|echeancier/, 'FACTURATION ET RÈGLEMENTS'],
    [/devis|proforma|offre|proposition commerciale/, 'OFFRE COMMERCIALE'],
    [/formation|atelier|seminaire/, 'FORMATION ET ACCOMPAGNEMENT'],
    [/cyber|securite|antivirus|pare-feu|firewall/, 'CYBERSÉCURITÉ'],
    [/sauvegarde|backup|restauration|donnees/, 'SAUVEGARDE ET PROTECTION DES DONNÉES'],
    [/reseau|wifi|serveur|infrastructure|videosurveillance|camera/, 'INFRASTRUCTURE ET RÉSEAUX'],
    [/site web|application|logiciel|developpement|plateforme|mobile/, 'DÉVELOPPEMENT WEB ET MOBILE'],
    [/infogerance|maintenance|assistance|support|abonnement|contrat/, 'INFOGÉRANCE ET ASSISTANCE'],
    [/rendez-vous|reunion|rencontre|visite/, 'PRISE DE RENDEZ-VOUS'],
    [/remerci|felicit|partenariat/, 'PARTENARIAT ET REMERCIEMENTS'],
  ]
  for (const [re, label] of rules) if (re.test(t)) return label
  return kind === 'relance' ? 'RELANCE DE PAIEMENT' : 'COURRIER OFFICIEL'
}
