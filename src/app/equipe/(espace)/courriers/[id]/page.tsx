import LetterView from '@/components/letters/LetterView'

export const maxDuration = 60

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Courrier' }

export default function Courrier(props: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string; ctx?: string }> }) {
  return <LetterView base="/equipe/courriers" {...props} />
}
