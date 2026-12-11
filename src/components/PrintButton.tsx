'use client'
export default function PrintButton() {
  return <button type="button" className="btn small" onClick={() => window.print()}>Imprimer ou enregistrer en PDF</button>
}
