import CrmView from '../CrmView'
export const dynamic = 'force-dynamic'
export const metadata = { title: 'CRM : suivi des pistes' }
export default async function Page({ searchParams }: { searchParams: Promise<{ statut?: string; nature?: string; client?: string; q?: string }> }) { return <CrmView vue="suivi" sp={await searchParams} /> }
