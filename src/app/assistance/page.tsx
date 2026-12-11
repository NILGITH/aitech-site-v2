import { Portal } from '@/components/infra/Portal'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Assistance et infogérance', description: 'Faites une demande d’assistance, de maintenance ou de dépannage auprès d’AITECH.', robots: { index: false, follow: false } }

export default function Page() {
  return <Portal slug="" />
}
