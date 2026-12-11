import { requirePerm } from '@/lib/access'
import { getStamp } from '@/lib/stamp'
import CachetForm from './CachetForm'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Cachet des documents' }

export default async function Cachet() {
  await requirePerm('parametres')
  const url = await getStamp()
  return (
    <div className="stack" style={{ gap: 24 }}>
      <h1 className="h2">Cachet des documents</h1>
      <p className="muted" style={{ maxWidth: 780 }}>L’image du cachet de AITECH Côte d’Ivoire apparaît sur les devis et les proformas, dans le bloc de signature. Utilisez de préférence un PNG à fond transparent, de 600 px de large environ.</p>
      <CachetForm value={url ?? ''} />
    </div>
  )
}
