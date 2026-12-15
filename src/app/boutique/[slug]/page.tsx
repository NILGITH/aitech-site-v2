import Link from 'next/link'
import { notFound } from 'next/navigation'
import Site from '@/components/Site'
import ProductGallery from '@/components/ProductGallery'
import AddToCart from '@/components/AddToCart'
import CartButton from '@/components/CartButton'
import { getProducts } from '@/lib/data'
import { discountOf, formatXof, priceOf } from '@/lib/format'

export const revalidate = 60

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const p = (await getProducts()).find((x) => x.slug === slug)
  return { title: p ? p.name : 'Produit', description: p?.summary ?? undefined }
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const all = await getProducts()
  const p = all.find((x) => x.slug === slug)
  if (!p) notFound()
  const d = discountOf(p)
  const images = [p.image_url || '/images/tech.jpg', ...(p.gallery ?? [])].filter((u, i, a) => u && a.indexOf(u) === i)
  const similar = all.filter((x) => x.slug !== p.slug && x.category === p.category).slice(0, 3)
  return (
    <Site>
      <section className="section white">
        <div className="wrap grid2" style={{ alignItems: 'start' }}>
          <ProductGallery images={images} name={p.name} badge={d > 0 ? `−${d} %` : undefined} />
          <div className="stack">
            <Link href="/boutique" className="link">← Toute la boutique</Link>
            <span className="tag">{p.category}</span>
            <h1 className="h1-training">{p.name}</h1>
            {p.summary && <p className="lead">{p.summary}</p>}
            {d > 0 && p.discount_label && <span className="promo-note">{p.discount_label}{p.discount_ends ? ` · jusqu’au ${new Date(p.discount_ends + 'T00:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}</span>}
            <p className="price-line">
              {d > 0 && <span className="price-old">{formatXof(p.price_xof)}</span>}
              <span className="price">{new Intl.NumberFormat('fr-FR').format(priceOf(p))} <small>FCFA</small></span>
            </p>
            <AddToCart slug={p.slug} name={p.name} />
            <h2 className="h2" style={{ marginTop: 16 }}>Description</h2>
            <p className="muted" style={{ whiteSpace: 'pre-line' }}>{p.description}</p>
          </div>
        </div>
      </section>
      {similar.length > 0 && (
        <section className="section">
          <div className="wrap stack">
            <h2 className="h2">Dans la même catégorie</h2>
            <div className="products">
              {similar.map((x) => (
                <article key={x.slug} className="product">
                  <div className="product-body">
                    <h3 className="h3">{x.name}</h3>
                    <p className="muted">{x.summary || x.description}</p>
                    <p className="price-line">{discountOf(x) > 0 && <span className="price-old">{formatXof(x.price_xof)}</span>}<span className="price">{new Intl.NumberFormat('fr-FR').format(priceOf(x))} <small>FCFA</small></span></p>
                    <Link href={`/boutique/${x.slug}`} className="btn small ghost" style={{ alignSelf: 'flex-start' }}>Voir les détails</Link>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}
      <CartButton items={all.map((x) => ({ slug: x.slug, price_xof: x.price_xof, discount_percent: x.discount_percent, discount_ends: x.discount_ends }))} />
    </Site>
  )
}
