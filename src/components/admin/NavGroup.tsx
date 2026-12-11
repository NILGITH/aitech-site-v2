'use client'
import { useState } from 'react'
import { usePathname } from 'next/navigation'
import { isActive } from './NavLink'

/** Groupe repliable du menu latéral. S’ouvre tout seul quand la page affichée en fait partie. */
export default function NavGroup({ title, color, hrefs, defaultOpen, count, exclusive, children }: {
  title: string
  color: string
  hrefs: string[]
  defaultOpen?: boolean
  count?: number
  exclusive?: boolean
  children: React.ReactNode
}) {
  const path = usePathname()
  const hasActive = hrefs.some((h) => isActive(path, h, h === '/admin' || h === '/equipe'))
  // L’utilisateur peut replier ; on rouvre seulement quand la page affichée change de groupe.
  const [state, setState] = useState<{ path: string; open: boolean }>({ path, open: Boolean(defaultOpen) || hasActive })
  const open = state.path === path ? state.open : state.open || hasActive
  const setOpen = (o: boolean) => setState({ path, open: o })
  return (
    <details name={exclusive ? 'nav-groupes' : undefined} className={`ng${hasActive ? ' on' : ''}`} style={{ ['--g' as string]: color }} open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary><span>{title}</span>{count ? <em>{count}</em> : null}</summary>
      <div className="ng-items">{children}</div>
    </details>
  )
}
