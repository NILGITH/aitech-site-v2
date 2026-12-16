export type LetterStatus = 'brouillon' | 'a_valider' | 'valide' | 'refuse' | 'envoye'
export type Letter = {
  id: string; number: string; kind: 'courrier' | 'relance' | 'client'; client_name: string; recipient_name: string | null; email: string | null
  subject: string; body: string; cc_emails: string[]; status: LetterStatus; ref_type: string | null; ref_id: string | null
  created_by: string | null; requested_at: string | null; validated_by: string | null; validated_at: string | null; dg_note: string | null
  sent_at: string | null; sent_ok: boolean | null; created_at: string
}
export const LETTER_STATUS: Record<LetterStatus, string> = { brouillon: 'Brouillon', a_valider: 'À valider par le DG', valide: 'Validé (envoi à refaire)', refuse: 'Refusé', envoye: 'Envoyé' }
export const LETTER_KIND: Record<Letter['kind'], string> = { courrier: 'Courrier', relance: 'Relance de paiement', client: 'Courrier client' }
export const frDate = (iso?: string | null) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Abidjan' }).format(iso ? new Date(iso) : new Date())
/** Modifiable tant que le DG n'a pas validé ; en validation, l'auteur ou le DG peut encore corriger le texte. */
export const editable = (s: LetterStatus) => s === 'brouillon' || s === 'refuse' || s === 'a_valider'
