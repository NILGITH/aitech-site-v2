import { notFound } from 'next/navigation'
import { Portal } from '@/components/infra/Portal'
import { RESERVED_SLUGS } from '@/lib/infra'

export const dynamic = 'force-dynamic'
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  return { title: 'Espace assistance', robots: { index: false, follow: false }, manifest: `/api/manifest?app=${encodeURIComponent(slug)}` }
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  if (!/^[a-z0-9][a-z0-9-]{1,60}$/.test(slug) || RESERVED_SLUGS.includes(slug)) notFound()
  return <Portal slug={slug} />
}
