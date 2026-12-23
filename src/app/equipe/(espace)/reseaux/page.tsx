import SocialBoard, { type SocialSp } from '@/components/SocialBoard'

export const metadata = { title: 'Réseaux sociaux' }

export default async function Social({ searchParams }: { searchParams: Promise<SocialSp> }) {
  return <SocialBoard sp={await searchParams} base="/equipe/reseaux" />
}
