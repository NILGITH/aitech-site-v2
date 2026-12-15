import Site from '@/components/Site'
import ShopGrid from '@/components/ShopGrid'
import CartButton from '@/components/CartButton'
import { Cta, PageHero } from '@/components/Blocks'
import { getProducts } from '@/lib/data'

export const revalidate = 60
export const metadata = { title: 'Boutique' }

export default async function Page() {
  const products = await getProducts()
  return (
    <Site>
      <PageHero title="Prêts à commander" lead="Des packs et services à prix fixe, pour démarrer vite : choisissez, ajoutez au panier, puis demandez un devis ou commandez." image="/images/tote.jpg" />
      <section className="section white"><div className="wrap"><ShopGrid products={products} /></div></section>
      <CartButton items={products.map((p) => ({ slug: p.slug, price_xof: p.price_xof, discount_percent: p.discount_percent, discount_ends: p.discount_ends }))} />
      <Cta title="Besoin de sur-mesure ?" text="Votre besoin ne rentre dans aucun pack ? Décrivez-le, nous vous faisons un devis personnalisé sous 24h." />
    </Site>
  )
}
