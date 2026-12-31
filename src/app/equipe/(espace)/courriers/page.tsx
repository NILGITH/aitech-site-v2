import LettersList from '@/components/letters/LettersList'

export const maxDuration = 60
export const dynamic = 'force-dynamic'
export const metadata = { title: 'Courriers' }

export default function Courriers({ searchParams }: { searchParams: Promise<{ erreur?: string; vue?: string }> }) {
  return <LettersList base="/equipe/courriers" searchParams={searchParams} />
}
