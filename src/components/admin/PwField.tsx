/** Champ « mot de passe de la session » exigé pour modifier ou supprimer dans le module Gestion. */
export default function PwField({ label = 'Votre mot de passe pour confirmer' }: { label?: string }) {
  return <label className="g-pw">{label}<input type="password" name="password" required autoComplete="current-password" /></label>
}
