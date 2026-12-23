import { requirePerm } from '@/lib/access'
import SocialBoard, { type SocialSp } from '@/components/SocialBoard'

export const metadata = { title: 'Publications' }

export default async function Publications({ searchParams }: { searchParams: Promise<SocialSp> }) {
  await requirePerm('communication.publications')
  return <SocialBoard sp={await searchParams} base="/admin/communication/publications" admin />
}
