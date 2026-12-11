'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

/** Lien du menu latéral. `exact` : actif seulement sur l’adresse exacte (accueils). `primary` : mis en relief. */
export function isActive(path: string, href: string, exact?: boolean) {
  return exact ? path === href : path === href || path.startsWith(`${href}/`)
}

export default function NavLink({ href, children, exact, primary }: { href: string; children: React.ReactNode; exact?: boolean; primary?: boolean }) {
  const path = usePathname()
  const active = isActive(path, href, exact || href === '/admin' || href === '/equipe')
  return <Link href={href} className={primary ? 'primary' : undefined} aria-current={active ? 'page' : undefined}>{children}</Link>
}
