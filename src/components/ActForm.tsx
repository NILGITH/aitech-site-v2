'use client'
import { useRef, useTransition, type ReactNode } from 'react'

type Res = { ok: boolean; message: string }

/** Affiche une confirmation flottante, visible quelle que soit la page. */
export function toast(text: string, ok = true) {
  if (typeof document === 'undefined') return
  const el = document.createElement('div')
  el.className = `act-toast ${ok ? 'ok' : 'err'}`
  el.setAttribute('role', 'status')
  el.innerHTML = `<i aria-hidden="true">${ok ? '✓' : '!'}</i><span></span>`
  el.querySelector('span')!.textContent = text
  document.body.appendChild(el)
  window.setTimeout(() => el.classList.add('out'), 2600)
  window.setTimeout(() => el.remove(), 3100)
}

const fr = (iso: string) => iso.split('-').reverse().join('/')

/** Formulaire à action serveur avec retour visuel : chargement, confirmation animée, message d'erreur. */
export default function ActForm({ action, messages, message = 'Enregistré', className, children }: {
  action: (f: FormData) => Promise<Res>
  messages?: Record<string, string>
  message?: string
  className?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLFormElement>(null)
  const [pending, start] = useTransition()
  return (
    <form
      ref={ref}
      className={`${className ?? ''}${pending ? ' is-pending' : ''}`.trim() || undefined}
      aria-busy={pending}
      action={(f) => start(async () => {
        const row = ref.current?.closest('li')
        let r: Res
        try { r = await action(f) } catch { r = { ok: false, message: 'Action impossible pour le moment. Réessayez.' } }
        if (!r.ok) { toast(r.message, false); row?.classList.add('shake'); window.setTimeout(() => row?.classList.remove('shake'), 600); return }
        const key = String(f.get('status') ?? '')
        const text = (messages?.[key] ?? message).replace('{date}', /^\d{4}-/.test(r.message) ? fr(r.message) : '')
        toast(text)
        row?.classList.add('flash')
        window.setTimeout(() => row?.classList.remove('flash'), 1400)
      })}
    >
      {children}
    </form>
  )
}
