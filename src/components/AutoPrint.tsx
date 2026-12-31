'use client'
import { useEffect } from 'react'
/** Ouvre la fenêtre d'impression dès que la page est affichée. */
export default function AutoPrint() {
  useEffect(() => { const t = setTimeout(() => window.print(), 600); return () => clearTimeout(t) }, [])
  return null
}
